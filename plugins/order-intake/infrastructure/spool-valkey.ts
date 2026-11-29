import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { INTAKE_SPOOL_TIMEOUT_MS } from '../domain/spool-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';

/** One stream entry as `XRANGE` answers it: the entry id and its fields, name then value. */
export type SpoolStreamEntry = [id: string, fields: string[]];

/** The Valkey commands the spool runs, so its unit test passes a fake. */
export interface SpoolValkey {
  /** `XADD` unless the stream already holds `max` entries; answers the new id, or null when the spool is full. */
  appendCapped(stream: string, max: number, fields: readonly string[]): Promise<string | null>;
  /** `XRANGE` from the start, or after `after` (exclusive), at most `count` entries. */
  range(stream: string, after: string | null, count: number): Promise<SpoolStreamEntry[]>;
  remove(stream: string, ids: readonly string[]): Promise<unknown>;
  length(stream: string): Promise<number>;
}

/** Injection token of the {@link SpoolValkey} the spool uses. */
export const SPOOL_VALKEY: unique symbol = Symbol('SpoolValkey');

/**
 * Appends only below the cap, in one atomic step: `XADD … MAXLEN` would trim the oldest entry, an order a buyer was told
 * was received (D3417). Answers false (nil) when the spool is full.
 */
const APPEND_CAPPED_SCRIPT = `
if redis.call('XLEN', KEYS[1]) >= tonumber(ARGV[1]) then return false end
return redis.call('XADD', KEYS[1], '*', unpack(ARGV, 2))
`;

const LOG_CONTEXT = 'OrderIntakeSpool';

/**
 * The spool's own ioredis client (D3417), never `PlatformValkey.run`, which fails open: no offline queue and no
 * retries, so while Valkey is down every command fails at once and the submit answers 503 instead of waiting in a
 * queue that could be lost. A connection fault is logged by class name only.
 */
@Injectable()
export class IoredisSpoolValkey implements SpoolValkey, OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(@Inject(ORDER_INTAKE_OPTIONS) options: OrderIntakePluginOptions) {
    this.redis = new Redis(options.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: INTAKE_SPOOL_TIMEOUT_MS,
      connectionName: 'order-intake-spool',
    });
    this.redis.on('error', (error: Error) => {
      Logger.debug(`The spool Valkey connection failed (${error.name})`, LOG_CONTEXT);
    });
  }

  async appendCapped(stream: string, max: number, fields: readonly string[]): Promise<string | null> {
    const id: unknown = await this.redis.eval(APPEND_CAPPED_SCRIPT, 1, stream, max, ...fields);
    return typeof id === 'string' ? id : null;
  }

  range(stream: string, after: string | null, count: number): Promise<SpoolStreamEntry[]> {
    return this.redis.xrange(stream, after === null ? '-' : `(${after}`, '+', 'COUNT', count);
  }

  remove(stream: string, ids: readonly string[]): Promise<unknown> {
    return this.redis.xdel(stream, ...ids);
  }

  length(stream: string): Promise<number> {
    return this.redis.xlen(stream);
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
