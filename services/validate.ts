import type { GraphData, GraphLink, GraphNode, SearchResult } from '../types';
import { findLinksBetween, linkKey } from '../utils/graph';

export interface RawSearchResponse {
  answer: string;
  relevantNodeIds: string[];
  relevantLinks: { source: string; target: string }[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const optStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/** Accept root object, or the arrays one level nested (some models wrap output). */
function locateGraph(raw: unknown): Record<string, unknown> | undefined {
  if (!isObj(raw)) return undefined;
  if (Array.isArray(raw.nodes) && Array.isArray(raw.links)) return raw;
  for (const v of Object.values(raw)) {
    if (isObj(v) && Array.isArray(v.nodes) && Array.isArray(v.links)) return v;
  }
  return undefined;
}

export function validateGraphData(raw: unknown): GraphData {
  const src = locateGraph(raw);
  if (!src) throw new Error("Model response is missing 'nodes' or 'links' arrays.");

  const nodes: GraphNode[] = [];
  const seen = new Set<string>();
  for (const n of src.nodes as unknown[]) {
    if (!isObj(n) || typeof n.id !== 'string' || n.id === '' || seen.has(n.id)) continue;
    seen.add(n.id);
    nodes.push({
      id: n.id,
      label: typeof n.label === 'string' && n.label ? n.label : n.id,
      domain: optStr(n.domain),
      definition: optStr(n.definition),
      sourceText: optStr(n.sourceText),
    });
  }

  const links: GraphLink[] = [];
  for (const l of src.links as unknown[]) {
    if (!isObj(l) || typeof l.source !== 'string' || typeof l.target !== 'string') continue;
    if (!seen.has(l.source) || !seen.has(l.target)) continue;
    const link: GraphLink = {
      source: l.source,
      target: l.target,
      label: typeof l.label === 'string' ? l.label : '',
    };
    if (typeof l.confidence === 'number' && Number.isFinite(l.confidence)) {
      link.confidence = Math.min(1, Math.max(0, l.confidence));
    }
    links.push(link);
  }
  return { nodes, links };
}

export function validateSearchResponse(raw: unknown): RawSearchResponse {
  if (!isObj(raw)) throw new Error('Model search response is not a JSON object.');
  const ids = Array.isArray(raw.relevant_nodes)
    ? raw.relevant_nodes.filter((x): x is string => typeof x === 'string')
    : [];
  const links = Array.isArray(raw.relevant_links)
    ? raw.relevant_links
        .filter(
          (x): x is { source: string; target: string } =>
            isObj(x) && typeof x.source === 'string' && typeof x.target === 'string'
        )
        .map((x) => ({ source: x.source, target: x.target }))
    : [];
  return {
    answer:
      typeof raw.answer === 'string' && raw.answer.trim()
        ? raw.answer.trim()
        : 'The model did not provide an answer.',
    relevantNodeIds: ids,
    relevantLinks: links,
  };
}

/** Resolve a validated model response against the real graph. */
export function resolveSearchResult(resp: RawSearchResponse, graph: GraphData): SearchResult {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const relevantNodes = [...new Set(resp.relevantNodeIds)]
    .map((id) => nodeMap.get(id))
    .filter((n): n is GraphNode => n !== undefined);
  const seen = new Set<string>();
  const relevantLinks: GraphLink[] = [];
  for (const r of resp.relevantLinks) {
    for (const l of findLinksBetween(graph.links, r.source, r.target)) {
      const k = linkKey(l);
      if (!seen.has(k)) {
        seen.add(k);
        relevantLinks.push(l);
      }
    }
  }
  return { answer: resp.answer, relevantNodes, relevantLinks };
}
