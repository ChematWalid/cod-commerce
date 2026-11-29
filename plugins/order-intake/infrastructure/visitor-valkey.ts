import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { VISITOR_VALKEY_TIMEOUT_MS } from '../domain/visitor-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';

/** One stream entry as `XRANGE` answers it: the entry id and its fields, name then value. */
export type StreamEntry = [id: string, fields: string[]];

/** The Valkey commands the visitor buffer and the purge cursors run, so their unit tests pass a fake. */
export interface VisitorValkey {
  xadd(stream: string, maxLength: number, fields: readonly string[]): Promise<unknown>;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  zremrangebyscore(key: string, below: number): Promise<unknown>;
  zcard(key: string): Promise<number>;
  /** Up to `count` entries from `start` (`-`, or `(id` for the entries after `id`). */
  xrange(stream: string, start: string, count: number): Promise<StreamEntry[]>;
  xdel(stream: string, ids: readonly string[]): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expireSeconds: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
  /** The `INFO memory` reply, for the memory guard that sheds visitor writes before the spool's (#356). */
  infoMemory(): Promise<string>;
}

/** Injection token of the {@link VisitorValkey} the buffer uses. */
export const VISITOR_VALKEY: unique symbol = Symbol('VisitorValkey');

const LOG_CONTEXT = 'OrderIntakeVisitors';

/**
 * The visitor buffer's own ioredis client (D3417): no offline queue and no retries, so an outage fails each command at
 * once instead of queueing beacons in memory, and auto-pipelining batches the commands of one beacon into one round
 * trip. A connection fault is logged by class name only.
 */
@Injectable()
export class IoredisVisitorValkey implements VisitorValkey, OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(@Inject(ORDER_INTAKE_OPTIONS) options: OrderIntakePluginOptions) {
    this.redis = new Redis(options.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      enableAutoPipelining: true,
      commandTimeout: VISITOR_VALKEY_TIMEOUT_MS,
      connectionName: 'order-intake-visitors',
    });
    this.redis.on('error', (error: Error) => {
      Logger.debug(`The visitor Valkey connection failed (${error.name})`, LOG_CONTEXT);
    });
  }

  xadd(stream: string, maxLength: number, fields: readonly string[]): Promise<unknown> {
    return this.redis.xadd(stream, 'MAXLEN', '~', maxLength, '*', ...fields);
  }

  zadd(key: string, score: number, member: string): Promise<unknown> {
    return this.redis.zadd(key, score, member);
  }

  expire(key: string, seconds: number): Promise<unknown> {
    return this.redis.expire(key, seconds);
  }

  zremrangebyscore(key: string, below: number): Promise<unknown> {
    return this.redis.zremrangebyscore(key, '-inf', `(${String(below)}`);
  }

  zcard(key: string): Promise<number> {
    return this.redis.zcard(key);
  }

  xrange(stream: string, start: string, count: number): Promise<StreamEntry[]> {
    return this.redis.xrange(stream, start, '+', 'COUNT', count);
  }

  xdel(stream: string, ids: readonly string[]): Promise<unknown> {
    return this.redis.xdel(stream, ...ids);
  }

  get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  set(key: string, value: string, expireSeconds: number): Promise<unknown> {
    return this.redis.set(key, value, 'EX', expireSeconds);
  }

  del(key: string): Promise<unknown> {
    return this.redis.del(key);
  }

  infoMemory(): Promise<string> {
    return this.redis.info('memory');
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
