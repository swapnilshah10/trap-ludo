// One request helper for /api. The database sleeps when nobody plays and takes
// a few seconds to wake, so "unavailable" is retried for a while.
import type { ApiError } from './api-types';

// offline = no usable answer: no network, a time-out, or something that is not our server.
export type FailCode = ApiError['error'] | 'offline';

export class ApiFailure extends Error {
  constructor(readonly code: FailCode) { super(code); }
}
export const failCode = (e: unknown): FailCode => (e instanceof ApiFailure ? e.code : 'offline');

const CODES: readonly string[] = ['bad_request', 'not_signed_in', 'bad_token', 'rate_limited', 'unavailable'] satisfies FailCode[];
const WAITS = [600, 1000, 1500, 2000, 2500]; // ms between tries, 7.6 s in all
const TRY_TIME = 8000;
const TOTAL_TIME = 12000;

interface Options { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal }

async function attempt<T>(path: string, { method = 'GET', body, signal }: Options): Promise<T> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  const timer = setTimeout(abort, TRY_TIME);
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();
  try {
    const res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        ...(method === 'GET' ? {} : { 'X-Trap-Ludo': '1' }),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: stop.signal,
    });
    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json();
    if (res.ok) return data as T;
    const code = (data as ApiError | null)?.error;
    throw new ApiFailure(code && CODES.includes(code) ? code : 'offline');
  } catch (e) {
    throw e instanceof ApiFailure ? e : new ApiFailure('offline');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const start = Date.now();
  for (let i = 0; ; i++) {
    try {
      return await attempt<T>(path, options);
    } catch (e) {
      const code = failCode(e);
      // Without an answer we cannot know whether a change went through, so only
      // reads are repeated then, and only once.
      const again = code === 'unavailable' ? i < WAITS.length : code === 'offline' && i === 0 && (options.method ?? 'GET') === 'GET';
      if (!again || options.signal?.aborted || Date.now() - start > TOTAL_TIME) throw e;
      await new Promise((done) => setTimeout(done, WAITS[i]));
      if (options.signal?.aborted) throw e;
    }
  }
}
