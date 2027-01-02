import { type ConfigService, Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_EVICTION_TIMEOUT_MS, SessionCacheEvictor } from '../../infrastructure/session-cache-evictor';

const TOKEN = 'synthetic-session-token';

const evictorOver = (remove: (token: string) => Promise<void>): SessionCacheEvictor =>
  new SessionCacheEvictor({ authOptions: { sessionCacheStrategy: { delete: remove } } } as unknown as ConfigService);

describe('SessionCacheEvictor', () => {
  let logged: string[];

  beforeEach(() => {
    logged = [];
    vi.spyOn(Logger, 'error').mockImplementation((line) => {
      logged.push(line);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('removes every session it is given', async () => {
    const removed: string[] = [];
    const evictor = evictorOver((token) => {
      removed.push(token);
      return Promise.resolve();
    });

    await evictor.evict([TOKEN, 'another']);

    expect(removed).toEqual([TOKEN, 'another']);
    expect(logged).toEqual([]);
  });

  it('logs a failed delete with its event and never the token the error quotes', async () => {
    const evictor = evictorOver((token) => Promise.reject(new TypeError(`DEL cod:session:${token} failed`)));

    await evictor.evict([TOKEN]);

    expect(logged).toEqual([JSON.stringify({ event: 'tenancy.session_cache.evict_failed', errorClass: 'TypeError' })]);
  });

  it('gives a cache that hangs up after its time limit, and still removes the other sessions', async () => {
    vi.useFakeTimers();
    const removed: string[] = [];
    const evictor = evictorOver((token) => {
      if (token === TOKEN) return new Promise(() => undefined);
      removed.push(token);
      return Promise.resolve();
    });

    const eviction = evictor.evict([TOKEN, 'another']);
    await vi.advanceTimersByTimeAsync(SESSION_EVICTION_TIMEOUT_MS);
    await eviction;

    expect(removed).toEqual(['another']);
    expect(logged).toEqual([
      JSON.stringify({ event: 'tenancy.session_cache.evict_failed', errorClass: 'SessionEvictionTimeoutError' }),
    ]);
  });
});
