import type { GraphData, GraphLink, GraphNode } from '../types';

type Endpoint = string | GraphNode;

/** Id of a link endpoint. d3 replaces string ids with node objects after simulation. */
export const idOf = (e: Endpoint): string => (typeof e === 'string' ? e : e.id);

/** Stable identity of a link: source, relation label and target. Safe for ids containing '-'. */
export const linkKey = (l: Pick<GraphLink, 'source' | 'target' | 'label'>): string =>
  `${idOf(l.source)}\u0000${l.label}\u0000${idOf(l.target)}`;

/** All links between two node ids, in either direction. */
export const findLinksBetween = (
  links: GraphLink[],
  a: string,
  b: string
): GraphLink[] =>
  links.filter((l) => {
    const s = idOf(l.source);
    const t = idOf(l.target);
    return (s === a && t === b) || (s === b && t === a);
  });

/** Add nodes and links from `next` that `prev` lacks (by node id and linkKey). Returns a new graph. */
export const mergeGraph = (prev: GraphData, next: GraphData): GraphData => {
  const nodeIds = new Set(prev.nodes.map((n) => n.id));
  const newNodes: GraphNode[] = [];
  for (const n of next.nodes) {
    if (!nodeIds.has(n.id)) { nodeIds.add(n.id); newNodes.push(n); }
  }
  const keys = new Set(prev.links.map(linkKey));
  const newLinks: GraphLink[] = [];
  for (const l of next.links) {
    const k = linkKey(l);
    if (!keys.has(k)) { keys.add(k); newLinks.push(l); }
  }
  return { nodes: [...prev.nodes, ...newNodes], links: [...prev.links, ...newLinks] };
};
