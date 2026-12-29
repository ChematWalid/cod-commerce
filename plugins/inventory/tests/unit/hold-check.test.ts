import { type MeterProvider, metrics } from '@opentelemetry/api';
import { type Injector, Logger, type RuntimeVendureConfig, type TransactionalConnection } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOLD_CHECK_GIVES_UP_AFTER_MS,
  HOLD_CHECK_TASK_ID,
  HOLD_CHECK_TIMEOUT_MS,
  HOLD_FAILURES_NAMED,
  HOLD_MISMATCHES_NAMED,
  HOLD_MISMATCHES_NAMED_PER_STORE,
} from '../../domain/constants';
import { type HoldFigures, holdMismatchesOf } from '../../domain/hold-check';
import { checkHolds } from '../../infrastructure/hold-check/hold-check';
import { configureHoldCheck, holdCheckTask } from '../../infrastructure/hold-check/hold-check.task';
import { HoldFiguresReader } from '../../infrastructure/hold-check/hold-figures.reader';

const recorded: [string, number][] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createGauge: (name: string) => ({ record: (value: number) => recorded.push([name, value]) }),
  }),
} as unknown as MeterProvider);

const right: HoldFigures = { variantId: '40', allocated: 2, owed: 2 };
const wrong = (variantId: string): HoldFigures => ({ variantId, allocated: 3, owed: 2 });
const many = (count: number) => Array.from({ length: count }, (_, index) => wrong(String(index + 1)));

const readerOf = (figuresByStore: Readonly<Record<string, readonly HoldFigures[]>>) => ({
  storesAfter: vi.fn((after: string, limit: number) =>
    Promise.resolve(
      Object.keys(figuresByStore)
        .filter((id) => Number(id) > Number(after))
        .slice(0, limit)
        .map((storeId) => ({ businessId: '9', storeId })),
    ),
  ),
  figuresOf: ({ storeId }: { storeId: string }) => Promise.resolve(figuresByStore[storeId] ?? []),
});

const lines: Record<string, unknown>[] = [];
beforeEach(() => {
  recorded.length = 0;
  lines.length = 0;
  vi.spyOn(Logger, 'error').mockImplementation((line) => {
    lines.push(line.startsWith('{') ? (JSON.parse(line) as Record<string, unknown>) : { line });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('holds that differ from the open orders', () => {
  it.each([
    ['as much as the orders hold', 2, 2, false],
    ['more than any order holds', 3, 2, true],
    ['less than the orders hold', 1, 2, true],
    ['units of an order that is over', 2, 0, true],
  ])('%s', (_case, allocated, owed, isMismatch) => {
    const store = { businessId: '9', storeId: '5' };
    const figures = { variantId: '42', allocated, owed };

    expect(holdMismatchesOf(store, [figures])).toEqual(isMismatch ? [{ ...store, ...figures }] : []);
  });
});

describe('the nightly hold check', () => {
  it('reads every store in pages, sets the gauge to what it found and logs the ids', async () => {
    const reader = readerOf({ '5': [right], '6': [right, wrong('61')], '7': [wrong('71')] });

    const counts = await checkHolds(reader, 2);

    expect(reader.storesAfter.mock.calls).toEqual([
      ['0', 2],
      ['6', 2],
      ['7', 2],
    ]);
    expect(counts).toEqual({ stores: 3, mismatched: 2 });
    expect(recorded).toEqual([['inventory_hold_mismatch_items', 2]]);
    const ids = { event: 'inventory.hold_mismatch', businessId: '9' };
    expect(lines).toEqual([
      { ...ids, storeId: '6', variantId: '61', allocated: 3, owed: 2 },
      { ...ids, storeId: '7', variantId: '71', allocated: 3, owed: 2 },
    ]);
  });

  it('sets the gauge back to 0 once every hold is right', async () => {
    await checkHolds(readerOf({ '5': [right] }));

    expect([recorded, lines]).toEqual([[['inventory_hold_mismatch_items', 0]], []]);
  });

  it('counts all, but names only the first of a store, so that one store does not hide another', async () => {
    const counts = await checkHolds(readerOf({ '5': many(HOLD_MISMATCHES_NAMED), '6': [wrong('61')] }));

    expect(counts.mismatched).toBe(HOLD_MISMATCHES_NAMED + 1);
    expect(lines).toHaveLength(HOLD_MISMATCHES_NAMED_PER_STORE + 1);
    expect(lines.at(-1)).toMatchObject({ storeId: '6' });
  });

  it('names no more than its limit in one run', async () => {
    const stores = Array.from({ length: 10 }, (_, index) => [String(index + 1), many(HOLD_MISMATCHES_NAMED_PER_STORE)]);

    await checkHolds(readerOf(Object.fromEntries(stores) as Record<string, HoldFigures[]>));

    expect(lines).toHaveLength(HOLD_MISMATCHES_NAMED);
  });

  const failingFor = (
    figures: Readonly<Record<string, readonly HoldFigures[]>>,
    isUnreadable: (id: string) => boolean,
  ) => {
    const reader = readerOf(figures);
    const figuresOf = (store: { businessId: string; storeId: string }) =>
      isUnreadable(store.storeId) ? Promise.reject(new TypeError('buyer 0550 is odd')) : reader.figuresOf(store);
    return { ...reader, figuresOf };
  };

  it('goes on after a store it could not read, names both, and fails without a gauge', async () => {
    const reader = failingFor({ '5': [right], '6': [], '7': [wrong('71')] }, (storeId) => storeId === '6');

    await expect(checkHolds(reader, 2)).rejects.toMatchObject({ code: 'inventory.hold-check-incomplete' });

    const ids = { businessId: '9' };
    expect(lines).toEqual([
      { event: 'inventory.hold_check_failed', ...ids, storeId: '6', failure: 'TypeError (unexpected)' },
      { event: 'inventory.hold_mismatch', ...ids, storeId: '7', variantId: '71', allocated: 3, owed: 2 },
    ]);
    expect(recorded).toEqual([]);
  });

  it('names only the first of many stores it could not read, and still names a mismatch', async () => {
    const unreadable = Array.from({ length: HOLD_FAILURES_NAMED + 1 }, (_, index) => [String(index + 1), []] as const);
    const last = String(HOLD_FAILURES_NAMED + 2);
    const reader = failingFor({ ...Object.fromEntries(unreadable), [last]: [wrong('71')] }, (id) => id !== last);

    await expect(checkHolds(reader)).rejects.toThrow(String(HOLD_FAILURES_NAMED + 1));

    expect(lines).toHaveLength(HOLD_FAILURES_NAMED + 1);
    expect(lines.at(-1)).toMatchObject({ event: 'inventory.hold_mismatch', storeId: last });
  });

  it.each([
    ['between two stores', '5', ['5']],
    ['while it read the last store', '6', ['5', '6']],
  ])('gives up, without a gauge, when its time ran out %s', async (_when, slowStore, readStores) => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const read: string[] = [];
    const reader = {
      ...readerOf({ '5': [], '6': [] }),
      figuresOf: ({ storeId }: { storeId: string }) => {
        read.push(storeId);
        if (storeId === slowStore) now = HOLD_CHECK_GIVES_UP_AFTER_MS;
        return Promise.resolve([right]);
      },
    };

    await expect(checkHolds(reader)).rejects.toMatchObject({ code: 'inventory.hold-check-too-long' });

    expect([read, recorded]).toEqual([readStores, []]);
    expect(HOLD_CHECK_GIVES_UP_AFTER_MS).toBeLessThan(HOLD_CHECK_TIMEOUT_MS);
  });

  it('reads both figures of a store in one statement, so that no order moves between them', async () => {
    const query = vi.fn(() => Promise.resolve([right]));
    const reader = new HoldFiguresReader({ rawConnection: { query } } as unknown as TransactionalConnection);

    await reader.figuresOf({ businessId: '9', storeId: '5' });

    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('the hold check as a scheduled task', () => {
  const run = async (reader: Partial<HoldFiguresReader>) => {
    const recordSuccess = vi.fn(() => Promise.resolve());
    const platform = { now: () => 0, recordSuccess };
    const injector = {
      get: (token: unknown) => (token === HoldFiguresReader ? reader : platform),
    } as unknown as Injector;
    const answer: unknown = await holdCheckTask.options.execute({ injector } as never).catch(() => 'failed');
    return { answer, heartbeats: recordSuccess.mock.calls.length };
  };

  it('is registered once', () => {
    const config = { schedulerOptions: { tasks: [holdCheckTask] } } as unknown as RuntimeVendureConfig;

    expect(configureHoldCheck(config).schedulerOptions.tasks.map(({ id }) => id)).toEqual([HOLD_CHECK_TASK_ID]);
  });

  it('moves its heartbeat only after a whole run, so that a failed one alerts', async () => {
    const done = await run({ storesAfter: () => Promise.resolve([]) });
    const failed = await run({ storesAfter: () => Promise.reject(new Error('timeout')) });
    const oneUnread = await run({
      storesAfter: (after) => Promise.resolve(after === '0' ? [{ businessId: '9', storeId: '5' }] : []),
      figuresOf: () => Promise.reject(new Error('timeout')),
    });

    expect(done).toEqual({ answer: { stores: 0, mismatched: 0 }, heartbeats: 1 });
    expect([failed, oneUnread]).toEqual([
      { answer: 'failed', heartbeats: 0 },
      { answer: 'failed', heartbeats: 0 },
    ]);
  });
});
