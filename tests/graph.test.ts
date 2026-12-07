import { describe, expect, it } from 'vitest';
import { findLinksBetween, idOf, linkKey } from '../utils/graph';
import type { GraphLink, GraphNode } from '../types';

const node = (id: string): GraphNode => ({ id, label: id });

describe('idOf', () => {
  it('returns string as is', () => expect(idOf('a')).toBe('a'));
  it('returns node id', () => expect(idOf(node('b'))).toBe('b'));
});

describe('linkKey', () => {
  it('is safe for ids containing dashes', () => {
    const k1 = linkKey({ source: 'a-b', target: 'c', label: 'x' });
    const k2 = linkKey({ source: 'a', target: 'b-c', label: 'x' });
    expect(k1).not.toBe(k2);
  });
  it('is equal for string and node endpoints', () => {
    expect(linkKey({ source: node('a'), target: node('b'), label: 'r' })).toBe(
      linkKey({ source: 'a', target: 'b', label: 'r' })
    );
  });
});

describe('findLinksBetween', () => {
  const links: GraphLink[] = [
    { source: 'a', target: 'b', label: 'one' },
    { source: node('b'), target: node('a'), label: 'two' },
    { source: 'a', target: 'c', label: 'other' },
  ];
  it('finds both directions and multiple relations', () => {
    expect(findLinksBetween(links, 'a', 'b').map((l) => l.label)).toEqual(['one', 'two']);
    expect(findLinksBetween(links, 'b', 'a')).toHaveLength(2);
  });
  it('returns empty when unlinked', () => {
    expect(findLinksBetween(links, 'b', 'c')).toEqual([]);
  });
});
