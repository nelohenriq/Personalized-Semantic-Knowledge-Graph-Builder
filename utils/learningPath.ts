import { GraphData, GraphNode } from '../types';
import { idOf } from './graph';

/** Undirected adjacency map; links to ids missing from the graph are ignored. */
const buildAdjacency = (graph: GraphData): Map<string, string[]> => {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const l of graph.links) {
    const a = idOf(l.source);
    const b = idOf(l.target);
    if (a === b || !adj.has(a) || !adj.has(b)) continue;
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  return adj;
};

/** Multi-source BFS. Returns parent map (sources map to null); the visited set is its key set. */
const bfs = (adj: Map<string, string[]>, sources: string[]): Map<string, string | null> => {
  const parent = new Map<string, string | null>();
  const queue: string[] = [];
  for (const s of sources) {
    parent.set(s, null);
    queue.push(s);
  }
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const next of adj.get(cur) ?? []) {
      if (parent.has(next)) continue; // also makes cycles harmless
      parent.set(next, cur);
      queue.push(next);
    }
  }
  return parent;
};

/**
 * Ordered learning steps needed to reach `goalId`.
 * Links are treated as undirected prerequisite-like relations. The path is the
 * shortest chain from the nearest known concept to the goal (known concepts
 * excluded), ordered nearest-first. With no known concepts, it starts at the
 * node farthest from the goal in its component. Returns [] if the goal is
 * missing, already known, or unreachable.
 */
export const buildLearningPath = (
  graph: GraphData,
  knownIds: Set<string>,
  goalId: string,
): GraphNode[] => {
  const adj = buildAdjacency(graph);
  if (!adj.has(goalId) || knownIds.has(goalId)) return [];
  const byId = new Map(graph.nodes.map(n => [n.id, n] as const));

  const known = [...knownIds].filter(id => adj.has(id));
  let parent: Map<string, string | null>;
  let chain: string[];

  if (known.length > 0) {
    parent = bfs(adj, known);
    if (!parent.has(goalId)) return [];
    // Walk goal -> known source; reverse to get source -> goal.
    chain = [];
    for (let cur: string | null = goalId; cur !== null; cur = parent.get(cur) ?? null) chain.push(cur);
    chain.reverse();
  } else {
    // BFS outward from the goal; the farthest node is the foundation to start from.
    parent = bfs(adj, [goalId]);
    const walkFrom = [...parent.keys()].pop()!; // last visited = farthest (BFS order)
    chain = [];
    for (let cur: string | null = walkFrom; cur !== null; cur = parent.get(cur) ?? null) chain.push(cur);
    // Already ordered farthest -> goal.
  }

  return chain
    .filter(id => !knownIds.has(id))
    .map(id => byId.get(id))
    .filter((n): n is GraphNode => !!n);
};
