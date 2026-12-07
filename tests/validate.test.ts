import { describe, expect, it } from 'vitest';
import { resolveSearchResult, validateGraphData, validateSearchResponse } from '../services/validate';

describe('validateGraphData', () => {
  it('dedupes node ids (first wins), drops bad ids', () => {
    const g = validateGraphData({
      nodes: [{ id: 'a', label: 'First' }, { id: 'a', label: 'Second' }, { id: '' }, { id: 3 }, 'x'],
      links: [],
    });
    expect(g.nodes).toEqual([
      { id: 'a', label: 'First', domain: undefined, definition: undefined, sourceText: undefined },
    ]);
  });
  it('falls back label to id', () => {
    expect(validateGraphData({ nodes: [{ id: 'a' }], links: [] }).nodes[0].label).toBe('a');
  });
  it('drops links to unknown ids', () => {
    const g = validateGraphData({
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: [{ source: 'a', target: 'b', label: 'ok' }, { source: 'a', target: 'zz', label: 'bad' }],
    });
    expect(g.links).toHaveLength(1);
    expect(g.links[0].label).toBe('ok');
  });
  it('clamps confidence and omits non-finite', () => {
    const g = validateGraphData({
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: [
        { source: 'a', target: 'b', label: 'hi', confidence: 5 },
        { source: 'a', target: 'b', label: 'lo', confidence: -2 },
        { source: 'a', target: 'b', label: 'nan', confidence: NaN },
        { source: 'a', target: 'b', label: 'str', confidence: '0.5' },
      ],
    });
    expect(g.links.map((l) => l.confidence)).toEqual([1, 0, undefined, undefined]);
  });
  it('accepts arrays nested one level', () => {
    expect(validateGraphData({ graph: { nodes: [{ id: 'a' }], links: [] } }).nodes).toHaveLength(1);
  });
  it.each([null, undefined, 'str', 5, [], {}, { nodes: [] }, { nodes: {}, links: [] }])(
    'rejects %j',
    (bad) => {
      expect(() => validateGraphData(bad)).toThrow(/missing 'nodes' or 'links'/);
    }
  );
});

describe('validateSearchResponse', () => {
  it('maps snake_case and filters junk', () => {
    const r = validateSearchResponse({
      answer: 'yes',
      relevant_nodes: ['a', 1, 'b'],
      relevant_links: [{ source: 'a', target: 'b', extra: 1 }, { source: 'a' }, null],
    });
    expect(r).toEqual({
      answer: 'yes',
      relevantNodeIds: ['a', 'b'],
      relevantLinks: [{ source: 'a', target: 'b' }],
    });
  });
  it('returns trimmed answer', () => {
    expect(validateSearchResponse({ answer: '  hi \n' }).answer).toBe('hi');
  });
  it('defaults missing/blank answer and arrays', () => {
    const r = validateSearchResponse({ answer: '   ' });
    expect(r.answer).toBe('The model did not provide an answer.');
    expect(r.relevantNodeIds).toEqual([]);
    expect(r.relevantLinks).toEqual([]);
  });
  it.each([null, 'x', [], 3])('rejects non-object %j', (bad) => {
    expect(() => validateSearchResponse(bad)).toThrow(/not a JSON object/);
  });
});

describe('resolveSearchResult', () => {
  it('drops unknown ids and dedupes links', () => {
    const graph = {
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      links: [{ source: 'a', target: 'b', label: 'r' }],
    };
    const res = resolveSearchResult(
      {
        answer: 'x',
        relevantNodeIds: ['a', 'a', 'nope'],
        relevantLinks: [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }],
      },
      graph
    );
    expect(res.relevantNodes.map((n) => n.id)).toEqual(['a']);
    expect(res.relevantLinks).toHaveLength(1);
  });
});
