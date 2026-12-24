import { describe, expect, it } from 'vitest';
import { VisitorFlushService } from '../../application/visitor-flush.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import type { VisitorRowWriterPort } from '../../domain/ports/visitor.port';
import type { VisitorHit, VisitorSessionUpdate } from '../../domain/visitor';
import { visitorFieldsOf } from '../../domain/visitor-codec';
import { VISITOR_FLUSH_BATCH, VISITOR_FLUSH_STORE_EVENT_BUDGET } from '../../domain/visitor-constants';
import type { OrderIntakePluginOptions } from '../../infrastructure/plugin-options';
import { ValkeyVisitorBuffer } from '../../infrastructure/valkey-visitor-buffer';
import { FakeVisitorValkey } from '../fakes/fake-visitor-valkey';

const OPTIONS: OrderIntakePluginOptions = { redisUrl: 'redis://unit.invalid:6379', appEnv: 'unit' };
const NO_DROPS = { dropped: () => undefined };
const NO_FLOW = { visitorsFlushed: () => undefined };
const STREAM = 'unit:visitors:beacon';
const NOW = new Date('2026-11-29T10:00:00.000Z');
const DAY_MS = 86_400_000;
const CTX = asOperationContext({});

/** A row writer that keeps events by stream id, as the table's key does, and records each session upsert. */
class RecordingRows implements VisitorRowWriterPort {
  readonly events = new Map<string, VisitorHit>();
  readonly sessions: VisitorSessionUpdate[] = [];

  insertEvents(_ctx: unknown, visits: readonly { streamId: string; hit: VisitorHit }[]): Promise<void> {
    for (const visit of visits) if (!this.events.has(visit.streamId)) this.events.set(visit.streamId, visit.hit);
    return Promise.resolve();
  }

  upsertSessions(_ctx: unknown, sessions: readonly VisitorSessionUpdate[]): Promise<void> {
    this.sessions.push(...sessions);
    return Promise.resolve();
  }
}

const aHit = (n: number, occurredAt = NOW): VisitorHit => ({
  kind: 'track',
  businessId: '4100000000000000001',
  storeId: '4200000000000000001',
  deviceId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  path: '/',
  referrer: null,
  attribution: null,
  occurredAt,
});

function aFlush(): {
  flush: VisitorFlushService;
  buffer: ValkeyVisitorBuffer;
  valkey: FakeVisitorValkey;
  rows: RecordingRows;
} {
  const valkey = new FakeVisitorValkey();
  const buffer = new ValkeyVisitorBuffer(valkey, OPTIONS, NO_DROPS);
  const rows = new RecordingRows();
  return {
    flush: new VisitorFlushService({ drain: buffer, rows, drops: NO_DROPS, flow: NO_FLOW }),
    buffer,
    valkey,
    rows,
  };
}

describe('the beacon flush (D3417)', () => {
  it('writes each buffered hit once and empties the stream', async () => {
    // Arrange
    const { flush, buffer, valkey, rows } = aFlush();
    await buffer.record(aHit(1));
    await buffer.record(aHit(2));

    // Act
    const report = await flush.flush(CTX, NOW);

    // Assert
    expect(report).toEqual({ written: 2, dropped: 0, overBudget: 0 });
    expect(rows.events.size).toBe(2);
    expect(rows.sessions).toHaveLength(2);
    expect(valkey.streams.get(STREAM)).toEqual([]);
  });

  it('keeps the same rows when a crash left written entries in the stream', async () => {
    // Arrange: the first run wrote the rows, then died before deleting the entries.
    const { flush, buffer, valkey, rows } = aFlush();
    await buffer.record(aHit(1));
    const entries = [...(valkey.streams.get(STREAM) ?? [])];
    await flush.flush(CTX, NOW);
    valkey.streams.set(STREAM, entries);

    // Act
    await flush.flush(CTX, NOW);

    // Assert
    expect(rows.events.size).toBe(1);
    expect(valkey.streams.get(STREAM)).toEqual([]);
  });

  it('writes events in stream id order and never writes a beacon an older build left in the stream', async () => {
    // Arrange
    const { flush, valkey, rows } = aFlush();
    valkey.streams.set(STREAM, [
      ['5-0', visitorFieldsOf(aHit(1))],
      ['3-0', visitorFieldsOf({ ...aHit(2), kind: 'beacon' })],
      ['10-0', visitorFieldsOf(aHit(3))],
    ]);

    // Act
    const report = await flush.flush(CTX, NOW);

    // Assert
    expect([...rows.events.keys()]).toEqual(['10-0', '5-0']);
    expect(report).toEqual({ written: 2, dropped: 1, overBudget: 0 });
    expect(rows.sessions).toHaveLength(2);
  });

  it('deletes unwritten an entry it cannot read or one older than the retention', async () => {
    // Arrange
    const { flush, buffer, valkey, rows } = aFlush();
    await buffer.record(aHit(1, new Date(NOW.getTime() - 40 * DAY_MS)));
    valkey.streams.get(STREAM)?.push(['9-9', ['k', 'beacon']]);

    // Act
    const report = await flush.flush(CTX, NOW);

    // Assert
    expect(report).toEqual({ written: 0, dropped: 2, overBudget: 0 });
    expect(rows.events.size).toBe(0);
    expect(valkey.streams.get(STREAM)).toEqual([]);
  });

  it('drains a backlog larger than one batch in one run', async () => {
    // Arrange
    const { flush, buffer, rows } = aFlush();
    for (let n = 0; n < VISITOR_FLUSH_BATCH + 3; n += 1) await buffer.record(aHit(n));

    // Act
    const report = await flush.flush(CTX, NOW);

    // Assert
    expect(report.written).toBe(VISITOR_FLUSH_BATCH + 3);
    expect(rows.events.size).toBe(VISITOR_FLUSH_BATCH + 3);
  });

  it("drops one store's page views past its budget for the run, counts them, and still empties the stream", async () => {
    // Arrange
    const valkey = new FakeVisitorValkey();
    const counted: [string, number][] = [];
    const drops = { dropped: (reason: string, count: number) => counted.push([reason, count]) };
    const buffer = new ValkeyVisitorBuffer(valkey, OPTIONS, drops);
    const rows = new RecordingRows();
    const flushed: [string, number][] = [];
    const flow = { visitorsFlushed: (outcome: string, count: number) => void flushed.push([outcome, count]) };
    const flush = new VisitorFlushService({ drain: buffer, rows, drops, flow });
    const flood = VISITOR_FLUSH_STORE_EVENT_BUDGET + 7;
    for (let n = 0; n < flood; n += 1) await buffer.record(aHit(n));

    // Act
    const report = await flush.flush(CTX, NOW);

    // Assert
    expect(report).toEqual({ written: VISITOR_FLUSH_STORE_EVENT_BUDGET, dropped: 0, overBudget: 7 });
    expect(rows.sessions).toHaveLength(VISITOR_FLUSH_STORE_EVENT_BUDGET);
    expect(counted).toEqual([['store_budget', 7]]);
    expect(flushed).toEqual([
      ['written', VISITOR_FLUSH_STORE_EVENT_BUDGET],
      ['dropped', 0],
      ['over_budget', 7],
    ]);
    expect(valkey.streams.get(STREAM)).toEqual([]);
  });

  it('upserts a device seen in two batches of one run once', async () => {
    // Arrange
    const { flush, buffer, rows } = aFlush();
    await buffer.record(aHit(1));
    for (let n = 2; n <= VISITOR_FLUSH_BATCH; n += 1) await buffer.record(aHit(n));
    await buffer.record(aHit(1, new Date(NOW.getTime() + 1000)));

    // Act
    await flush.flush(CTX, NOW);

    // Assert
    expect(rows.sessions).toHaveLength(VISITOR_FLUSH_BATCH);
    expect(rows.events.size).toBe(VISITOR_FLUSH_BATCH + 1);
  });
});
