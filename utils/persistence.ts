import { GraphData, GraphLink, GraphNode } from '../types';
import { idOf } from './graph';

/** Saved app session. API keys are never stored here (see utils/settings). */
export interface Session {
  version: 1;
  graph: GraphData;
  knownIds: string[];
  /** Names of source documents. */
  documents: string[];
}

const PREFIX = 'kgb:';
const SESSION_KEY = `${PREFIX}session`;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const optStr = (v: unknown) => v === undefined || typeof v === 'string';

/** Validate untrusted JSON into a Session; returns null if malformed. Strips unknown fields and x/y state. */
export const parseSession = (json: string): Session | null => {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.graph)) return null;
  const { nodes, links } = raw.graph;
  if (!Array.isArray(nodes) || !Array.isArray(links)) return null;

  const outNodes: GraphNode[] = [];
  const ids = new Set<string>();
  for (const n of nodes) {
    if (!isObj(n) || typeof n.id !== 'string' || typeof n.label !== 'string') return null;
    if (!optStr(n.domain) || !optStr(n.sourceText) || !optStr(n.definition)) return null;
    if (ids.has(n.id)) continue;
    ids.add(n.id);
    const node: GraphNode = { id: n.id, label: n.label };
    if (n.domain !== undefined) node.domain = n.domain as string;
    if (n.sourceText !== undefined) node.sourceText = n.sourceText as string;
    if (n.definition !== undefined) node.definition = n.definition as string;
    outNodes.push(node);
  }

  const outLinks: GraphLink[] = [];
  for (const l of links) {
    if (!isObj(l) || typeof l.label !== 'string') return null;
    const s = isObj(l.source) ? l.source.id : l.source;
    const t = isObj(l.target) ? l.target.id : l.target;
    if (typeof s !== 'string' || typeof t !== 'string') return null;
    if (!ids.has(s) || !ids.has(t)) continue; // drop dangling links
    const link: GraphLink = { source: s, target: t, label: l.label };
    if (typeof l.confidence === 'number') link.confidence = l.confidence;
    outLinks.push(link);
  }

  const strArr = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every(x => typeof x === 'string') ? (v as string[]) : null;
  const known = strArr(raw.knownIds);
  const docs = strArr(raw.documents);
  if (!known || !docs) return null;

  return {
    version: 1,
    graph: { nodes: outNodes, links: outLinks },
    knownIds: known.filter(id => ids.has(id)),
    documents: docs,
  };
};

/** Serialize with link endpoints flattened to ids (d3 mutates them into objects). */
const serialize = (s: Session): string =>
  JSON.stringify({
    ...s,
    graph: {
      nodes: s.graph.nodes.map(({ id, label, domain, sourceText, definition }) => ({ id, label, domain, sourceText, definition })),
      links: s.graph.links.map(l => ({ source: idOf(l.source), target: idOf(l.target), label: l.label, confidence: l.confidence })),
    },
  });

/** JSON string for download. */
export const exportSession = (s: Session): string => JSON.stringify(JSON.parse(serialize(s)), null, 2);

/** Returns false if storage is unavailable or full. */
export const saveSession = (s: Session): boolean => {
  try {
    localStorage.setItem(SESSION_KEY, serialize(s));
    return true;
  } catch {
    return false;
  }
};

export const loadSession = (): Session | null => {
  try {
    const json = localStorage.getItem(SESSION_KEY);
    return json ? parseSession(json) : null;
  } catch {
    return null;
  }
};

/**
 * Autosave step. An empty session is skipped, never cleared: storage is removed only by an
 * explicit clear action (clearSession), so a transiently empty state cannot erase saved work.
 */
export const autosaveSession = (s: Session): 'skipped' | 'saved' | 'failed' => {
  if (s.graph.nodes.length === 0 && s.knownIds.length === 0 && s.documents.length === 0) return 'skipped';
  return saveSession(s) ? 'saved' : 'failed';
};

export const clearSession = (): void => {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* storage unavailable */ }
};
