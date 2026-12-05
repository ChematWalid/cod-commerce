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

/** How one slide scores, trims, keeps and counts its sets. */
export interface VelocitySlide {
  readonly score: number;
  readonly cutoff: number;
  readonly ttlSeconds: number;
  readonly since: readonly number[];
  /** The newest members a set keeps; older ones are dropped. */
  readonly keep: number;
}

/** The Valkey command velocity runs, so its unit tests pass a fake. */
export interface VelocityValkey {
  /**
   * In one transaction, per set: adds `member` at `score`, drops members scored below `cutoff` and all but the newest
   * `keep`, keeps the set `ttlSeconds` and answers, for each of `since`, how many members are scored at or above it.
   */
  slide(windows: readonly VelocityWindow[], slide: VelocitySlide): Promise<number[][]>;
}

/** Injection token of the {@link VelocityValkey}. */
export const VELOCITY_VALKEY: unique symbol = Symbol('VelocityValkey');

/** The commands of one set besides its ZCOUNTs: ZADD, ZREMRANGEBYSCORE, ZREMRANGEBYRANK, the ZCOUNTs, then EXPIRE. */
const FIXED_COMMANDS_PER_SET = 4;
const ZCOUNT_OFFSET = 3;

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
    { score, cutoff, ttlSeconds, since, keep }: VelocitySlide,
  ): Promise<number[][]> {
    const transaction = this.redis.multi();
    for (const { key, member } of windows) {
      transaction
        .zadd(key, score, member)
        .zremrangebyscore(key, '-inf', `(${String(cutoff)}`)
        .zremrangebyrank(key, 0, -(keep + 1));
      for (const from of since) transaction.zcount(key, from, '+inf');
      transaction.expire(key, ttlSeconds);
    }
    const replies = (await transaction.exec()) ?? [];
    const failed = replies.find(([error]) => error !== null)?.[0];
    if (failed) throw failed;
    const perSet = FIXED_COMMANDS_PER_SET + since.length;
    return windows.map((_, set) =>
      since.map((__, index) => Number(replies[set * perSet + ZCOUNT_OFFSET + index]?.[1])),
    );
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
