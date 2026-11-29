import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { INTAKE_SPOOL_TIMEOUT_MS } from '../domain/spool-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';

/** One stream entry as `XRANGE` answers it: the entry id and its fields, name then value. */
export type SpoolStreamEntry = [id: string, fields: string[]];

/** How a guarded append ended (D3493): the entry's id, or why nothing was written. */
export type GuardedAppend =
  { readonly kind: 'appended'; readonly id: string } | { readonly kind: 'duplicate' | 'full' | 'store_full' };

/** The keys and limits of one guarded append. */
export interface AppendKeys {
  readonly stream: string;
  readonly marker: string;
  readonly storeCounter: string;
  readonly max: number;
  readonly storeMax: number;
  readonly ttlSeconds: number;
}

/** The keys of one removal; `marker` and `storeCounter` are null for an entry that could not be read. */
export interface RemoveKeys {
  readonly stream: string;
  readonly attempts: string;
  readonly marker: string | null;
  readonly storeCounter: string | null;
  /** Set to move the entry to this dead-letter stream, with its reason, before it is deleted. */
  readonly dead: { readonly stream: string; readonly reason: string; readonly ttlSeconds: number } | null;
}

/** The Valkey commands the spool runs, so its unit test passes a fake. */
export interface SpoolValkey {
  append(keys: AppendKeys, fields: readonly string[]): Promise<GuardedAppend>;
  /** `XRANGE` from the start, or after `after` (exclusive), at most `count` entries. */
  range(stream: string, after: string | null, count: number): Promise<SpoolStreamEntry[]>;
  remove(keys: RemoveKeys, id: string): Promise<void>;
  /** Adds one to `id`'s attempt count in the `attempts` hash; answers the new count. */
  countAttempt(attempts: string, id: string, ttlSeconds: number): Promise<number>;
  length(stream: string): Promise<number>;
  exists(key: string): Promise<number>;
}

/** Injection token of the {@link SpoolValkey} the spool uses. */
export const SPOOL_VALKEY: unique symbol = Symbol('SpoolValkey');

/**
 * One atomic append (D3417, D3493): answers `duplicate` when the quote hash's marker exists (checked first, so a resend
 * is answered as received even when the spool is full), refuses when the stream holds `max` entries (never `MAXLEN`,
 * which would trim an order a buyer was told was received) or when the store's share counter is at `storeMax`;
 * otherwise `XADD`s, sets the marker to the new id and counts the entry in the store's share.
 */
const APPEND_SCRIPT = `
if redis.call('EXISTS', KEYS[2]) == 1 then return {'duplicate'} end
if redis.call('XLEN', KEYS[1]) >= tonumber(ARGV[1]) then return {'full'} end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[2]) then return {'store_full'} end
local id = redis.call('XADD', KEYS[1], '*', unpack(ARGV, 4))
redis.call('SET', KEYS[2], id, 'EX', ARGV[3])
redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], ARGV[3])
return {'appended', id}
`;

/**
 * One atomic removal: optionally copies the entry to the dead-letter stream (with its reason and source id; entries
 * older than the retention are trimmed by `MINID` and the stream expires `ttl` after its last entry, so no buyer data
 * outlives the retention), deletes it and its attempt count, and, when it was there and readable, one unit of its
 * store's share and its quote-hash marker if the marker still names this entry.
 */
const REMOVE_SCRIPT = `
if ARGV[3] == '1' then
  local found = redis.call('XRANGE', KEYS[1], ARGV[1], ARGV[1])
  if #found == 1 then
    local fields = found[1][2]
    table.insert(fields, 'dead') table.insert(fields, ARGV[4])
    table.insert(fields, 'from') table.insert(fields, ARGV[1])
    redis.call('XADD', KEYS[5], '*', unpack(fields))
    redis.call('XTRIM', KEYS[5], 'MINID', ARGV[6])
    redis.call('EXPIRE', KEYS[5], ARGV[5])
  end
end
local removed = redis.call('XDEL', KEYS[1], ARGV[1])
redis.call('HDEL', KEYS[2], ARGV[1])
if removed == 1 and ARGV[2] == '1' then
  if redis.call('GET', KEYS[3]) == ARGV[1] then redis.call('DEL', KEYS[3]) end
  if tonumber(redis.call('GET', KEYS[4]) or '0') > 0 then redis.call('DECR', KEYS[4]) end
end
return removed
`;

const LOG_CONTEXT = 'OrderIntakeSpool';
const MS_PER_SECOND = 1000;

/** The smallest stream id still inside a retention of `ttlSeconds`: ids are epoch milliseconds first. */
const oldestKeptId = (ttlSeconds: number): string => `${String(Date.now() - ttlSeconds * MS_PER_SECOND)}-0`;
const FLAG = { yes: '1', no: '0' } as const;

function guardedAppendOf(reply: unknown): GuardedAppend {
  const [kind, id] = Array.isArray(reply) ? (reply as unknown[]) : [];
  if (kind === 'appended' && typeof id === 'string') return { kind, id };
  if (kind === 'duplicate' || kind === 'full' || kind === 'store_full') return { kind };
  throw new Error('the spool append answered an unknown reply');
}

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

  async append(keys: AppendKeys, fields: readonly string[]): Promise<GuardedAppend> {
    const { stream, marker, storeCounter, max, storeMax, ttlSeconds } = keys;
    const keyList = [stream, marker, storeCounter];
    return guardedAppendOf(
      await this.redis.eval(APPEND_SCRIPT, keyList.length, ...keyList, max, storeMax, ttlSeconds, ...fields),
    );
  }

  range(stream: string, after: string | null, count: number): Promise<SpoolStreamEntry[]> {
    return this.redis.xrange(stream, after === null ? '-' : `(${after}`, '+', 'COUNT', count);
  }

  async remove(keys: RemoveKeys, id: string): Promise<void> {
    const readable = keys.marker !== null && keys.storeCounter !== null;
    // An unreadable entry has no marker or share: its own stream key stands in, and the script never touches them.
    const keyList = [keys.stream, keys.attempts, keys.marker ?? keys.stream, keys.storeCounter ?? keys.stream];
    keyList.push(keys.dead?.stream ?? keys.stream);
    const dead =
      keys.dead === null
        ? [FLAG.no, '', '0', '0']
        : [FLAG.yes, keys.dead.reason, keys.dead.ttlSeconds, oldestKeptId(keys.dead.ttlSeconds)];
    await this.redis.eval(REMOVE_SCRIPT, keyList.length, ...keyList, id, readable ? FLAG.yes : FLAG.no, ...dead);
  }

  async countAttempt(attempts: string, id: string, ttlSeconds: number): Promise<number> {
    const count = await this.redis.hincrby(attempts, id, 1);
    await this.redis.expire(attempts, ttlSeconds);
    return count;
  }

  length(stream: string): Promise<number> {
    return this.redis.xlen(stream);
  }

  exists(key: string): Promise<number> {
    return this.redis.exists(key);
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
