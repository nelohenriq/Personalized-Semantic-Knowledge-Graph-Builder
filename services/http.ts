export const REQUEST_TIMEOUT_MS = 120_000;

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/** Combine the caller signal with a timeout. Call `dispose` when finished. */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    wasTimeout: () => timedOut && !signal?.aborted,
    dispose: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

/** Reject with AbortError as soon as `signal` aborts, even if `p` never settles. */
function untilAborted<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); }
    );
  });
}

/** Run fetch plus `read` under one timeout/caller-signal scope. */
async function timedFetch<T>(
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  read: (response: Response, signal: AbortSignal) => Promise<T>
): Promise<T> {
  const t = withTimeout(signal, timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: t.signal });
    return await read(response, t.signal);
  } catch (error) {
    if (t.wasTimeout()) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, { cause: error });
    }
    throw error;
  } finally {
    t.dispose();
  }
}

/**
 * fetch with a timeout (default 120s) combined with an optional caller signal.
 * Caller abort rejects with the original AbortError; timeout rejects with a plain Error.
 * The timeout covers the headers only. Use `fetchText` when the body must be covered too.
 */
export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  signal?: AbortSignal,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<Response> {
  return timedFetch(url, init, signal, timeoutMs, async (response) => response);
}

export interface TextResponse {
  status: number;
  ok: boolean;
  /** Body text. For a non-ok response whose body cannot be read, ''. */
  text: string;
}

/**
 * Like fetchWithTimeout, but the body is read inside the timed section, so a stalled
 * body still times out and a caller abort interrupts it (rejecting with AbortError).
 */
export function fetchText(
  url: string,
  init: RequestInit = {},
  signal?: AbortSignal,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<TextResponse> {
  return timedFetch(url, init, signal, timeoutMs, async (response, timed) => {
    let text: string;
    try {
      text = await untilAborted(response.text(), timed);
    } catch (error) {
      // An unreadable error body is not fatal; the status still says what failed.
      if (response.ok || timed.aborted) throw error;
      text = '';
    }
    return { status: response.status, ok: response.ok, text };
  });
}

/** Strip a ```json fence and parse. */
export function parseModelJson(raw: string): unknown {
  let text = raw.trim();
  const match = text.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  if (match && match[1]) text = match[1];
  try {
    return JSON.parse(text);
  } catch (parseError) {
    throw new Error(
      `The model returned invalid JSON. ${parseError instanceof Error ? parseError.message : ''}`.trim(),
      { cause: parseError }
    );
  }
}

/**
 * Build the single error thrown to callers. AbortError passes through untouched.
 * Network failures get a friendly message; others get one prefix only.
 */
export function toServiceError(error: unknown, action: string, provider: string): Error {
  if (isAbortError(error)) return error as Error;
  const detail = error instanceof Error ? error.message : String(error);
  if (error instanceof TypeError && /fetch|network/i.test(detail)) {
    return new Error(`Could not connect to ${provider}. Check your connection.`, { cause: error });
  }
  return new Error(`Failed to ${action} with ${provider}: ${detail}`, { cause: error });
}
