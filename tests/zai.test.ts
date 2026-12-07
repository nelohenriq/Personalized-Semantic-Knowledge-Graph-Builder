import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractKnowledgeGraphZai } from '../services/zaiService';

describe('zaiService extract', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('happy path returns validated graph', async () => {
    const content = JSON.stringify({ nodes: [{ id: 'a', label: 'A' }], links: [] });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const g = await extractKnowledgeGraphZai('text', 'glm', 'KEY');
    expect(g.nodes[0].id).toBe('a');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer KEY');
  });

  it('maps 401 to invalid key error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
    await expect(extractKnowledgeGraphZai('t', 'm', 'bad')).rejects.toThrow(
      'Failed to generate knowledge graph with Z.ai: Invalid Z.ai API key (401).'
    );
  });

  it('maps network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(extractKnowledgeGraphZai('t', 'm', 'k')).rejects.toThrow('Could not connect to Z.ai');
  });
});
