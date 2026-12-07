import type { GraphLink, GraphNode } from '../types';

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
