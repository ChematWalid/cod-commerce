import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type {
  LiveCounterPort,
  VisitorBufferPort,
  VisitorDrainPort,
  VisitorDropMeter,
} from '../domain/ports/visitor.port';
import type { BufferedVisit, VisitorHit } from '../domain/visitor';
import { visitorFieldsOf, visitorHitFromFields } from '../domain/visitor-codec';
import {
  LIVE_KEY_EXPIRE_SECONDS,
  LIVE_KEY_PART,
  LIVE_TTL_SECONDS,
  VISITOR_FAULT_WARN_INTERVAL_MS,
  VISITOR_STREAM_KEY_PART,
  VISITOR_STREAM_MAX,
} from '../domain/visitor-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { OtelVisitorDropMeter } from './visitor-drop.metric';
import { VisitorMemoryGuard } from './visitor-memory-guard';
import { VISITOR_VALKEY, type VisitorValkey } from './visitor-valkey';

const LOG_CONTEXT = 'OrderIntakeVisitors';
const MS_PER_SECOND = 1000;

/** The score below which a live member is stale at `at`. */
const liveFloorOf = (at: Date): number => at.getTime() - LIVE_TTL_SECONDS * MS_PER_SECOND;

/**
 * The visitor buffer on Valkey (D3417, D3423, D3482). Every hit `ZADD`s its device into the store's sorted set
 * `{env}:live:{storeId}`, scored by the epoch milliseconds it arrived, and trims the set below the live window, so it
 * never outgrows a minute of devices even while nobody reads it; a page view also `XADD`s itself to the stream
 * `{env}:visitors:beacon` (`MAXLEN ~`). A read trims, then counts: no per-device keys and no `SCAN`. While Valkey is
 * above `VISITOR_SHED_MEMORY_RATIO` of its memory, a hit writes nothing at all and is counted as dropped (#356): the
 * spool and the queues keep the room. A write that fails is dropped and logged, never thrown: the buyer's page must not fail on analytics,
 * and a lost beacon only lowers a count for a minute. The log names the operation, the error class and the store,
 * never the device or the address; one warning per operation and minute, the rest at debug.
 */
@Injectable()
export class ValkeyVisitorBuffer implements VisitorBufferPort, VisitorDrainPort, LiveCounterPort {
  private readonly lastWarnAt = new Map<string, number>();
  private readonly memory: VisitorMemoryGuard;

  constructor(
    @Inject(VISITOR_VALKEY) private readonly valkey: VisitorValkey,
    @Inject(ORDER_INTAKE_OPTIONS) private readonly options: OrderIntakePluginOptions,
    @Inject(OtelVisitorDropMeter) private readonly drops: VisitorDropMeter,
  ) {
    this.memory = new VisitorMemoryGuard(valkey);
  }

  async record(hit: VisitorHit): Promise<void> {
    if (await this.memory.isOver(hit.occurredAt.getTime())) {
      this.drops.dropped('memory', 1);
      return;
    }
    const live = this.liveKeyOf(hit.storeId);
    const commands = [
      this.valkey.zadd(live, hit.occurredAt.getTime(), hit.deviceId),
      this.valkey.zremrangebyscore(live, liveFloorOf(hit.occurredAt)),
      this.valkey.expire(live, LIVE_KEY_EXPIRE_SECONDS),
    ];
    // Only page views reach the shared stream: a store flooded with beacons can never push other stores' events out.
    if (hit.kind === 'track')
      commands.push(this.valkey.xadd(this.streamKey(), VISITOR_STREAM_MAX, visitorFieldsOf(hit)));
    try {
      await Promise.all(commands);
    } catch (error: unknown) {
      this.report('record', hit.storeId, error, hit.occurredAt.getTime());
    }
  }

  async count(storeId: string, now: Date): Promise<number> {
    const live = this.liveKeyOf(storeId);
    await this.valkey.zremrangebyscore(live, liveFloorOf(now));
    return this.valkey.zcard(live);
  }

  async oldest(count: number, after: string | null): Promise<readonly BufferedVisit[]> {
    const start = after === null ? '-' : `(${after}`;
    const entries = await this.valkey.xrange(this.streamKey(), start, count);
    return entries.map(([streamId, fields]) => ({ streamId, hit: visitorHitFromFields(fields) }));
  }

  async remove(streamIds: readonly string[]): Promise<void> {
    if (streamIds.length === 0) return;
    await this.valkey.xdel(this.streamKey(), streamIds);
  }

  private streamKey(): string {
    return `${this.options.appEnv}:${VISITOR_STREAM_KEY_PART}`;
  }

  private liveKeyOf(storeId: string): string {
    return `${this.options.appEnv}:${LIVE_KEY_PART}:${storeId}`;
  }

  private report(operation: string, storeId: string, error: unknown, at: number): void {
    const kind = error instanceof Error ? error.name : typeof error;
    const message = `The visitor buffer ${operation} failed (${kind}) for store ${storeId}; the hit is dropped`;
    const last = this.lastWarnAt.get(operation);
    if (last !== undefined && at - last < VISITOR_FAULT_WARN_INTERVAL_MS) {
      Logger.debug(message, LOG_CONTEXT);
      return;
    }
    this.lastWarnAt.set(operation, at);
    Logger.warn(message, LOG_CONTEXT);
  }
}
