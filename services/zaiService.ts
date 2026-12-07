import { GraphData, SearchResult } from '../types';
import { fetchWithTimeout, parseModelJson, toServiceError } from './http';
import { buildExtractionPrompt, buildSearchPrompt } from './prompts';
import { resolveSearchResult, validateGraphData, validateSearchResponse } from './validate';

const ZAI_API_ENDPOINT = 'https://api.z.ai/api/paas/v4/chat/completions';
const PROVIDER = 'Z.ai';

async function callZai(prompt: string, model: string, apiKey: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetchWithTimeout(
    ZAI_API_ENDPOINT,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1,
      }),
    },
    signal
  );

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Invalid Z.ai API key (401).');
    }
    const errorText = await response.text().catch(() => '');
    if (errorText.includes('余额不足')) {
      throw new Error('Your Z.ai account has an insufficient balance. Recharge it on the Z.ai website.');
    }
    let detail = errorText || `status ${response.status}`;
    try {
      detail = JSON.parse(errorText)?.error?.message || detail;
    } catch {
      // not JSON, keep raw text
    }
    throw new Error(`API request failed: ${detail}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content) {
    throw new Error('API response is missing the expected content field.');
  }
  return parseModelJson(content);
}

export async function extractKnowledgeGraphZai(
  text: string,
  model: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<GraphData> {
  try {
    const parsed = await callZai(buildExtractionPrompt(text), model, apiKey, signal);
    return validateGraphData(parsed);
  } catch (error) {
    console.error('Error calling Z.ai API:', error);
    throw toServiceError(error, 'generate knowledge graph', PROVIDER);
  }
}

export async function performSemanticSearchZai(
  query: string,
  graphData: GraphData,
  model: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<SearchResult> {
  try {
    const parsed = await callZai(buildSearchPrompt(query, graphData), model, apiKey, signal);
    return resolveSearchResult(validateSearchResponse(parsed), graphData);
  } catch (error) {
    console.error('Error calling Z.ai API for semantic search:', error);
    throw toServiceError(error, 'perform semantic search', PROVIDER);
  }
}
