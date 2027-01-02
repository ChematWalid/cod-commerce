import type { Redis } from 'ioredis';

/** Resolves once `redis` is connected, or after `waitMs`, whichever comes first. */
export function readyWithin(redis: Redis, waitMs: number): Promise<void> {
  if (redis.status === 'ready') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, waitMs);
    redis.once('ready', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
