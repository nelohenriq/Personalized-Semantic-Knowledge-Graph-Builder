import { GoogleGenAI, Type } from "@google/genai";
import { GraphData, SearchResult } from '../types';
import { isAbortError, parseModelJson, REQUEST_TIMEOUT_MS } from './http';
import { buildExtractionPrompt, buildSearchPrompt } from './prompts';
import { resolveSearchResult, validateGraphData, validateSearchResponse } from './validate';

// Older models (2.5 flash / flash-lite) are "no longer available to new users", and the
// gemini-flash-latest alias / gemini-3.5-flash hung without answering when tested (2026-12-07).
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const clients = new Map<string, GoogleGenAI>();
function getClient(apiKey: string): GoogleGenAI {
  let client = clients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({ apiKey });
    clients.set(apiKey, client);
  }
  return client;
}

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    nodes: {
      type: Type.ARRAY,
      description: "A list of concepts or entities, which will be the nodes of the graph.",
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING, description: "A unique identifier for the node (e.g., the concept name in lowercase and snake_case)." },
          label: { type: Type.STRING, description: "The display name of the concept." },
          domain: { type: Type.STRING, description: "The general subject area or domain this concept belongs to (e.g., 'Physics', 'Computer Science')." },
          definition: { type: Type.STRING, description: "A brief definition of the concept based on the text." },
          sourceText: { type: Type.STRING, description: "A short, relevant quote from the source text where this concept was identified." }
        },
        required: ["id", "label", "domain", "definition", "sourceText"],
      },
    },
    links: {
      type: Type.ARRAY,
      description: "A list of relationships between the concepts, which will be the edges of the graph.",
      items: {
        type: Type.OBJECT,
        properties: {
          source: { type: Type.STRING, description: "The ID of the source node." },
          target: { type: Type.STRING, description: "The ID of the target node." },
          label: { type: Type.STRING, description: "A label describing the relationship (e.g., 'is-a', 'related-to', 'part-of')." },
          confidence: { type: Type.NUMBER, description: "A score from 0 to 1 indicating the confidence in this relationship." }
        },
        required: ["source", "target", "label", "confidence"],
      },
    },
  },
  required: ["nodes", "links"],
};

const searchResponseSchema = {
    type: Type.OBJECT,
    properties: {
        answer: {
            type: Type.STRING,
            description: "A concise, natural language answer to the user's question based on the provided knowledge graph context."
        },
        relevant_nodes: {
            type: Type.ARRAY,
            description: "An array of the string IDs of the nodes from the context that are most relevant to the answer.",
            items: { type: Type.STRING }
        },
        relevant_links: {
            type: Type.ARRAY,
            description: "An array of objects, where each object represents a relevant link and contains the 'source' and 'target' node IDs.",
            items: {
                type: Type.OBJECT,
                properties: {
                    source: { type: Type.STRING },
                    target: { type: Type.STRING }
                },
                required: ["source", "target"]
            }
        }
    },
    required: ["answer", "relevant_nodes", "relevant_links"]
};

function errorStatus(error: unknown): { status?: number; code?: number | string; text: string } {
  const e = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  const status = typeof e?.status === 'number' ? e.status : undefined;
  const code = typeof e?.code === 'number' || typeof e?.code === 'string' ? e.code : undefined;
  const text = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return { status, code, text };
}

/** Map known Gemini API errors to one clear message. AbortError passes through. */
function handleGeminiError(error: unknown, action: string): Error {
  if (isAbortError(error)) return error as Error;
  console.error(`Error calling Gemini API to ${action}:`, error);

  const { status, code, text } = errorStatus(error);
  const numeric = status ?? (typeof code === 'number' ? code : undefined);

  if (numeric === 429 || code === 'RESOURCE_EXHAUSTED' || text.includes('resource_exhausted') || text.includes('quota')) {
    return new Error(
      'You exceeded your Google Gemini API quota. Check your plan and billing details, or wait and try again.',
      { cause: error }
    );
  }
  if (
    numeric === 401 ||
    numeric === 403 ||
    text.includes('api key not valid') ||
    text.includes('api_key_invalid') ||
    text.includes('permission_denied')
  ) {
    return new Error('Authentication error: the Google Gemini API key is invalid or lacks permission.', { cause: error });
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new Error(`Failed to ${action} with Gemini: ${detail}`, { cause: error });
}

async function callGemini(
  prompt: string,
  schema: object,
  apiKey: string,
  signal?: AbortSignal
): Promise<unknown> {
  if (!apiKey) throw new Error('Google Gemini API Key is required.');

  // Combine caller signal with timeout.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await getClient(apiKey).models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        abortSignal: controller.signal,
      },
    });
    const text = response.text;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Gemini returned an empty response.');
    }
    return parseModelJson(text);
  } catch (error) {
    if (timedOut && !signal?.aborted) {
      throw new Error(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`, { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function extractKnowledgeGraph(
  text: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<GraphData> {
  try {
    const parsed = await callGemini(buildExtractionPrompt(text), responseSchema, apiKey, signal);
    return validateGraphData(parsed);
  } catch (error) {
    throw handleGeminiError(error, 'generate knowledge graph');
  }
}

export async function performSemanticSearch(
  query: string,
  graphData: GraphData,
  apiKey: string,
  signal?: AbortSignal
): Promise<SearchResult> {
  try {
    const parsed = await callGemini(buildSearchPrompt(query, graphData), searchResponseSchema, apiKey, signal);
    return resolveSearchResult(validateSearchResponse(parsed), graphData);
  } catch (error) {
    throw handleGeminiError(error, 'perform semantic search');
  }
}
