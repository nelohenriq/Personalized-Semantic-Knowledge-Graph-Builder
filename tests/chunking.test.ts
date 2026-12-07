import { describe, expect, it } from 'vitest';
import { CHUNK_OVERLAP, CHUNK_SIZE, computeTextStats, countWords, splitIntoChunks } from '../utils/chunking';

describe('splitIntoChunks', () => {
  it('returns no chunks for empty text', () => {
    expect(splitIntoChunks('')).toEqual([]);
  });

  it('returns one chunk when text fits', () => {
    expect(splitIntoChunks('abc', 10, 2)).toEqual(['abc']);
    expect(splitIntoChunks('a'.repeat(10), 10, 2)).toHaveLength(1);
  });

  it('steps by size - overlap and keeps a tiny tail', () => {
    // step 8: chunks start at 0, 8; the second covers 8..11.
    expect(splitIntoChunks('abcdefghijk', 10, 2)).toEqual(['abcdefghij', 'ijk']);
  });

  it('adds no pure-overlap chunk on exact multiples', () => {
    // 18 = 10 + 8: second chunk starts at 8 and reaches the end exactly.
    const text = 'x'.repeat(18);
    const chunks = splitIntoChunks(text, 10, 2);
    expect(chunks.map((c) => c.length)).toEqual([10, 10]);
  });

  it('covers every character with the default sizes', () => {
    const text = Array.from({ length: CHUNK_SIZE * 3 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    const chunks = splitIntoChunks(text);
    const step = CHUNK_SIZE - CHUNK_OVERLAP;
    expect(chunks).toHaveLength(Math.ceil((text.length - CHUNK_SIZE) / step) + 1);
    const rebuilt = chunks.map((c, i) => (i === 0 ? c : c.slice(CHUNK_OVERLAP))).join('');
    expect(rebuilt).toBe(text);
  });
});

describe('computeTextStats', () => {
  it('counts words, chars and real chunks of the full text', () => {
    const text = 'word '.repeat(50_000); // 250k chars, longer than the stored-text cap
    expect(computeTextStats(text)).toEqual({
      words: 50_000,
      chars: 250_000,
      chunks: splitIntoChunks(text).length,
    });
  });

  it('uses a given chunk count and handles empty text', () => {
    expect(computeTextStats('a b', 7).chunks).toBe(7);
    expect(computeTextStats('   ')).toEqual({ words: 0, chars: 3, chunks: 1 });
    expect(countWords('')).toBe(0);
  });
});
