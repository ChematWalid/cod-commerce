import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { VELOCITY_VALKEY_TIMEOUT_MS } from '../domain/constants';
import { SPAM_OPTIONS, type SpamPluginOptions } from './plugin-options';

/** One sorted set a submit lands in, and its member there. */
export interface VelocityWindow {
  readonly key: string;
  readonly member: string;
}

/** The Valkey command velocity runs, so its unit tests pass a fake. */
export interface VelocityValkey {
  /**
   * In one transaction, per window: adds `member` at `score`, drops members scored below `cutoff`, keeps the set
   * `ttlSeconds` and answers how many members remain.
   */
  slide(windows: readonly VelocityWindow[], score: number, cutoff: number, ttlSeconds: number): Promise<number[]>;
}

/** Injection token of the {@link VelocityValkey}. */
export const VELOCITY_VALKEY: unique symbol = Symbol('VelocityValkey');

/** The commands of one window in the transaction: ZADD, ZREMRANGEBYSCORE, ZCARD, EXPIRE; ZCARD's reply is third. */
const COMMANDS_PER_WINDOW = 4;
const ZCARD_OFFSET = 2;

/**
 * Velocity's own ioredis client (D4503, the visitor buffer's pattern): no offline queue, no retries and a short
 * command timeout, so an outage fails a submit's lookup at once instead of queueing it.
 */
@Injectable()
export class IoredisVelocityValkey implements VelocityValkey, OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(@Inject(SPAM_OPTIONS) options: SpamPluginOptions) {
    this.redis = new Redis(options.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: VELOCITY_VALKEY_TIMEOUT_MS,
      connectionName: 'spam-velocity',
    });
    this.redis.on('error', (error: Error) => {
      Logger.debug(`The spam velocity Valkey connection failed (${error.name})`, 'SpamVelocity');
    });
  }

  async slide(
    windows: readonly VelocityWindow[],
    score: number,
    cutoff: number,
    ttlSeconds: number,
  ): Promise<number[]> {
    const transaction = this.redis.multi();
    for (const { key, member } of windows) {
      transaction
        .zadd(key, score, member)
        .zremrangebyscore(key, '-inf', `(${String(cutoff)}`)
        .zcard(key)
        .expire(key, ttlSeconds);
    }
    const replies = (await transaction.exec()) ?? [];
    const failed = replies.find(([error]) => error !== null)?.[0];
    if (failed) throw failed;
    return windows.map((_, index) => Number(replies[index * COMMANDS_PER_WINDOW + ZCARD_OFFSET]?.[1]));
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
