import { SimulationNodeDatum, SimulationLinkDatum } from 'd3-force';

export interface GraphNode extends SimulationNodeDatum {
  id: string;
  label: string;
  domain?: string;
  sourceText?: string;
  definition?: string;
  x?: number;
  y?: number;
}

export interface GraphLink extends SimulationLinkDatum<GraphNode> {
  source: string | GraphNode;
  target: string | GraphNode;
  label: string;
  confidence?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface SearchResult {
  answer: string;
  relevantNodes: GraphNode[];
  relevantLinks: GraphLink[];
}

export type ApiProvider = 'zai' | 'google-gemini' | 'openrouter' | 'ollama';
