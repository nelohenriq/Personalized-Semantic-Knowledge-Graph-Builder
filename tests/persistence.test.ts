import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autosaveSession, clearSession, loadSession, saveSession, type Session } from '../utils/persistence';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => { data.set(k, v); }),
    removeItem: vi.fn((k: string) => { data.delete(k); }),
  };
}

const session = (over: Partial<Session> = {}): Session => ({
  version: 1,
  graph: { nodes: [{ id: 'a', label: 'A' }], links: [] },
  knownIds: [],
  documents: ['doc.txt'],
  ...over,
});

const empty = session({ graph: { nodes: [], links: [] }, documents: [] });

describe('autosaveSession', () => {
  let storage: ReturnType<typeof memoryStorage>;
  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saves a non-empty session', () => {
    expect(autosaveSession(session())).toBe('saved');
    expect(loadSession()?.documents).toEqual(['doc.txt']);
  });

  it('skips an empty session and never erases the saved one', () => {
    saveSession(session());
    expect(autosaveSession(empty)).toBe('skipped');
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(loadSession()?.graph.nodes[0].id).toBe('a');
  });

  it('reports failure when storage is full', () => {
    storage.setItem.mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(autosaveSession(session())).toBe('failed');
  });

  it('clearSession removes the saved session', () => {
    saveSession(session());
    clearSession();
    expect(loadSession()).toBeNull();
  });
});
