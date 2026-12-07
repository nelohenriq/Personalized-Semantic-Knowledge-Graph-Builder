import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchText, fetchWithTimeout, isAbortError, parseModelJson, toServiceError } from '../services/http';

function hangingFetch() {
  return vi.fn((_url: unknown, init?: RequestInit) =>
    new Promise<Response>((_res, rej) => {
      if (init?.signal?.aborted) return rej(new DOMException('aborted', 'AbortError'));
      init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    })
  );
}

describe('fetchWithTimeout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('rejects with timeout error', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = fetchWithTimeout('http://x', {}, undefined, 5000);
    const assertion = expect(p).rejects.toThrow('Request timed out after 5s.');
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });

  it('passes through caller abort as AbortError', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const ac = new AbortController();
    const p = fetchWithTimeout('http://x', {}, ac.signal, 5000);
    const caught = p.catch((e) => e);
    ac.abort();
    const err = await caught;
    expect(isAbortError(err)).toBe(true);
  });

  it('rejects immediately if caller signal already aborted', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const ac = new AbortController();
    ac.abort();
    await expect(fetchWithTimeout('http://x', {}, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('returns response and clears timer', async () => {
    const res = new Response('ok');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
    await expect(fetchWithTimeout('http://x')).resolves.toBe(res);
    expect(vi.getTimerCount()).toBe(0);
  });
});

/** Response whose headers arrive but whose body never finishes. */
function stalledBodyFetch() {
  const res = { ok: true, status: 200, text: () => new Promise<string>(() => {}) } as unknown as Response;
  return vi.fn().mockResolvedValue(res);
}

describe('fetchText', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('times out when the body never resolves', async () => {
    vi.stubGlobal('fetch', stalledBodyFetch());
    const p = fetchText('http://x', {}, undefined, 5000);
    const assertion = expect(p).rejects.toThrow('Request timed out after 5s.');
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects with AbortError when the caller aborts during the body read', async () => {
    vi.stubGlobal('fetch', stalledBodyFetch());
    const ac = new AbortController();
    const p = fetchText('http://x', {}, ac.signal, 5000);
    const caught = p.catch((e) => e);
    await vi.advanceTimersByTimeAsync(0); // headers resolved, body pending
    ac.abort();
    const err = await caught;
    expect(isAbortError(err)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns status, ok and body text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('hello', { status: 201 })));
    await expect(fetchText('http://x')).resolves.toEqual({ status: 201, ok: true, text: 'hello' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns empty text when a non-ok body cannot be read', async () => {
    const res = { ok: false, status: 500, text: () => Promise.reject(new Error('broken')) } as unknown as Response;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
    await expect(fetchText('http://x')).resolves.toEqual({ status: 500, ok: false, text: '' });
  });
});

describe('parseModelJson / toServiceError', () => {
  it('strips json fences', () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
  it('throws friendly error on bad JSON', () => {
    expect(() => parseModelJson('nope')).toThrow(/invalid JSON/);
  });
  it('maps network TypeError', () => {
    expect(toServiceError(new TypeError('Failed to fetch'), 'do', 'P').message).toBe(
      'Could not connect to P. Check your connection.'
    );
  });
  it('prefixes other errors once and passes AbortError', () => {
    expect(toServiceError(new Error('boom'), 'do', 'P').message).toBe('Failed to do with P: boom');
    const a = new DOMException('x', 'AbortError');
    expect(toServiceError(a, 'do', 'P')).toBe(a);
  });
});
