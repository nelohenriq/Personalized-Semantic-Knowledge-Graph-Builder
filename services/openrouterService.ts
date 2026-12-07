import { GraphData, SearchResult } from '../types';
import { fetchWithTimeout, parseModelJson, toServiceError } from './http';
import { buildExtractionPrompt, buildSearchPrompt } from './prompts';
import { resolveSearchResult, validateGraphData, validateSearchResponse } from './validate';

const OPENROUTER_API_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const PROVIDER = 'OpenRouter';

interface OpenRouterBody {
  error?: { message?: string };
  choices?: { message?: { content?: unknown } }[];
}

async function callOpenRouter(prompt: string, model: string, apiKey: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetchWithTimeout(
    OPENROUTER_API_ENDPOINT,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'http://localhost:3000', // Required by OpenRouter for identification
        'X-Title': 'Personalized Semantic Knowledge Graph Builder', // Recommended by OpenRouter
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        stream: false,
      }),
    },
    signal
  );

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Invalid OpenRouter API key (401).');
    }
    const errorText = await response.text().catch(() => '');
    let detail = errorText || `status ${response.status}`;
    try {
      detail = JSON.parse(errorText)?.error?.message || detail;
    } catch {
      // not JSON, keep raw text
    }
    throw new Error(`API request failed (${response.status}): ${detail}`);
  }

  const bodyText = await response.text();
  if (!bodyText) throw new Error('API returned an empty response body.');
  let data: OpenRouterBody;
  try {
    data = JSON.parse(bodyText);
  } catch (e) {
    throw new Error('API returned a non-JSON response body.', { cause: e });
  }
  if (data?.error?.message) throw new Error(`API error: ${data.error.message}`);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content) {
    throw new Error('API returned an empty content field.');
  }
  return parseModelJson(content);
}

export async function extractKnowledgeGraphOpenRouter(
  text: string,
  model: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<GraphData> {
  try {
    const parsed = await callOpenRouter(buildExtractionPrompt(text), model, apiKey, signal);
    return validateGraphData(parsed);
  } catch (error) {
    console.error('Error calling OpenRouter API:', error);
    throw toServiceError(error, 'generate knowledge graph', PROVIDER);
  }
}

export async function performSemanticSearchOpenRouter(
  query: string,
  graphData: GraphData,
  model: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<SearchResult> {
  try {
    const parsed = await callOpenRouter(buildSearchPrompt(query, graphData), model, apiKey, signal);
    return resolveSearchResult(validateSearchResponse(parsed), graphData);
  } catch (error) {
    console.error('Error calling OpenRouter API for semantic search:', error);
    throw toServiceError(error, 'perform semantic search', PROVIDER);
  }
}
