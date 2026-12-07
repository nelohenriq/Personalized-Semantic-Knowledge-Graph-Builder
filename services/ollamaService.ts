import { GraphData, SearchResult } from '../types';
import { fetchWithTimeout, parseModelJson, toServiceError } from './http';
import { buildExtractionPrompt, buildSearchPrompt } from './prompts';
import { resolveSearchResult, validateGraphData, validateSearchResponse } from './validate';

const OLLAMA_BASE = 'http://localhost:11434';
const OLLAMA_API_ENDPOINT = `${OLLAMA_BASE}/api/generate`;
const PROVIDER = 'Ollama';

/**
 * Fetches the list of available models from a local Ollama instance.
 */
export async function getOllamaModels(signal?: AbortSignal): Promise<string[]> {
  try {
    const response = await fetchWithTimeout(`${OLLAMA_BASE}/api/tags`, {}, signal);
    if (!response.ok) {
      throw new Error(`Ollama server responded with status ${response.status}`);
    }
    const data = await response.json();
    if (!data.models || !Array.isArray(data.models)) {
      throw new Error('Invalid response format from Ollama /api/tags');
    }
    return data.models.map((model: { name: string }) => model.name);
  } catch (error) {
    console.error('Error fetching Ollama models:', error);
    if (error instanceof TypeError && /fetch|network/i.test(error.message)) {
      throw new Error(
        `Could not connect to Ollama server at ${OLLAMA_BASE}. Please ensure Ollama is running and accessible.`,
        { cause: error }
      );
    }
    throw error;
  }
}

async function callOllama(prompt: string, model: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetchWithTimeout(
    OLLAMA_API_ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, format: 'json', stream: false }),
    },
    signal
  );
  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }
  const data = await response.json();
  const content = data?.response;
  if (typeof content !== 'string' || !content) {
    throw new Error('API returned an empty response.');
  }
  return parseModelJson(content);
}

/**
 * Extracts a knowledge graph from text using a local Ollama instance.
 */
export async function extractKnowledgeGraphOllama(
  text: string,
  model: string,
  signal?: AbortSignal
): Promise<GraphData> {
  try {
    const parsed = await callOllama(buildExtractionPrompt(text), model, signal);
    return validateGraphData(parsed);
  } catch (error) {
    console.error('Error calling Ollama API:', error);
    throw toServiceError(error, 'generate knowledge graph', PROVIDER);
  }
}

export async function performSemanticSearchOllama(
  query: string,
  graphData: GraphData,
  model: string,
  signal?: AbortSignal
): Promise<SearchResult> {
  try {
    const parsed = await callOllama(buildSearchPrompt(query, graphData), model, signal);
    return resolveSearchResult(validateSearchResponse(parsed), graphData);
  } catch (error) {
    console.error('Error calling Ollama API for semantic search:', error);
    throw toServiceError(error, 'perform semantic search', PROVIDER);
  }
}
