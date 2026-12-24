import { Redis } from 'ioredis';
import { LOCKOUT_SCRIPT, REFUND_SCRIPT, TOKEN_BUCKET_SCRIPT } from './limiter-scripts';

/** How long a Valkey command may take before the limiter gives up on it (D31). */
export const COMMAND_TIMEOUT_MS = 250;

/** The custom commands {@link createLimiterRedis} defines on the client. */
export interface LimiterRedis extends Redis {
  rlTokenBucket(key: string, capacity: number, windowMs: number, nowMs?: number): Promise<[number, number, number]>;
  rlRefund(key: string, capacity: number, windowMs: number, nowMs?: number): Promise<number>;
  rlLockout(
    lockKey: string,
    levelKey: string,
    initial: number,
    max: number,
    memory: number,
    growth: number,
  ): Promise<number>;
}

/**
 * A client that fails fast instead of hanging a request (D31): no offline queue, so a command sent while the
 * socket is down is rejected at once, and a command timeout, so a socket that stops answering is too.
 */
export function createLimiterRedis(url: string): LimiterRedis {
  const redis = new Redis(url, {
    enableOfflineQueue: false,
    commandTimeout: COMMAND_TIMEOUT_MS,
    maxRetriesPerRequest: 0,
    connectionName: 'rate-limit',
  });
  redis.defineCommand('rlTokenBucket', { numberOfKeys: 1, lua: TOKEN_BUCKET_SCRIPT });
  redis.defineCommand('rlRefund', { numberOfKeys: 1, lua: REFUND_SCRIPT });
  redis.defineCommand('rlLockout', { numberOfKeys: 2, lua: LOCKOUT_SCRIPT });
  return redis as LimiterRedis;
}
