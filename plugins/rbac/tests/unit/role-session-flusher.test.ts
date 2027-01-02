import { SessionCacheEvictor } from '@cod/plugin-tenancy';
import { type ConfigService, Logger, type TransactionalConnection } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_REDELETE_DELAY_MS } from '../../domain/constants';
import { RoleSessionFlusher } from '../../infrastructure/role-session-flusher';

const TOKEN = 'synthetic-session-token';

function connectionReading(getMany: () => Promise<{ token: string }[]>): TransactionalConnection {
  const query: object = new Proxy({}, { get: (_target, method) => (method === 'getMany' ? getMany : () => query) });
  return { rawConnection: { getRepository: () => query } } as unknown as TransactionalConnection;
}

function flusher(
  getMany: () => Promise<{ token: string }[]>,
  remove: (token: string) => Promise<void>,
): RoleSessionFlusher {
  const config = { authOptions: { sessionCacheStrategy: { delete: remove } } } as unknown as ConfigService;
  return new RoleSessionFlusher(connectionReading(getMany), new SessionCacheEvictor(config));
}

describe('RoleSessionFlusher', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('removes the sessions at once and again after the delay', async () => {
    vi.useFakeTimers();
    const remove = vi.fn(() => Promise.resolve());

    await flusher(() => Promise.resolve([{ token: TOKEN }]), remove).flushAdministrators([1]);
    const atOnce = remove.mock.calls.length;
    await vi.advanceTimersByTimeAsync(SESSION_REDELETE_DELAY_MS);

    expect([atOnce, remove.mock.calls.length]).toEqual([1, 2]);
  });

  it.each([
    ['the cache refuses', () => Promise.resolve([{ token: TOKEN }])],
    ['the sessions cannot be read', () => Promise.reject(new Error(`query failed near ${TOKEN}`))],
  ])('writes no session token to the log when %s', async (_when, getMany) => {
    vi.useFakeTimers();
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const remove = (token: string): Promise<void> => Promise.reject(new Error(`DEL ${token} failed`));

    await flusher(getMany, remove).flushAdministrators([1]);

    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain(TOKEN);
  });
});
