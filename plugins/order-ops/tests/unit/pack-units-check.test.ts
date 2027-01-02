import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSISTENCY_DRIFT_LOG_MAX } from '../../domain/constants';
import { checkPackUnits } from '../../infrastructure/pack-units.check';

const recorded: [string, number][] = [];
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createGauge: (name: string) => ({ record: (value: number) => recorded.push([name, value]) }),
  }),
} as unknown as MeterProvider);

const readerOf = (ordersByStore: Readonly<Record<string, readonly string[]>>) => ({
  storesAfter: (after: string, limit: number) =>
    Promise.resolve(
      Object.keys(ordersByStore)
        .filter((id) => Number(id) > Number(after))
        .slice(0, limit),
    ),
  mismatchesIn: vi.fn((storeIds: readonly string[]) =>
    Promise.resolve(
      storeIds.flatMap((storeId) =>
        (ordersByStore[storeId] ?? []).map((codOrderId) => ({ businessId: '1', storeId, codOrderId })),
      ),
    ),
  ),
});

describe('the nightly check of the units in packs', () => {
  const lines: unknown[] = [];

  beforeEach(() => {
    recorded.length = 0;
    lines.length = 0;
    vi.spyOn(Logger, 'error').mockImplementation((line) => void lines.push(JSON.parse(line)));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the stores page by page, sets the gauge to the orders it found and logs their ids', async () => {
    const reader = readerOf({ '5': [], '6': ['61'], '7': ['71', '72'] });

    const counts = await checkPackUnits(reader, 2);

    expect(reader.mismatchesIn.mock.calls).toEqual([[['5', '6']], [['7']]]);
    expect(counts).toEqual({ packUnitsMismatched: 3 });
    expect(recorded).toEqual([['order_pack_units_mismatch_orders', 3]]);
    expect(lines).toEqual(
      [
        ['6', '61'],
        ['7', '71'],
        ['7', '72'],
      ].map(([storeId, codOrderId]) => ({
        event: 'order_ops.pack_units.mismatch',
        businessId: '1',
        storeId,
        codOrderId,
      })),
    );
  });

  it('sets the gauge back to 0 once every order is right', async () => {
    await checkPackUnits(readerOf({ '5': [] }));

    expect(recorded).toEqual([['order_pack_units_mismatch_orders', 0]]);
    expect(lines).toEqual([]);
  });

  it('counts every order but names only the first', async () => {
    const many = Array.from({ length: CONSISTENCY_DRIFT_LOG_MAX }, (_, index) => String(index + 1));

    const counts = await checkPackUnits(readerOf({ '5': many, '6': many }), 1);

    expect(counts).toEqual({ packUnitsMismatched: 2 * CONSISTENCY_DRIFT_LOG_MAX });
    expect(lines).toHaveLength(CONSISTENCY_DRIFT_LOG_MAX);
  });

  it('names a store it cannot read, tells what is wrong in the others, and fails', async () => {
    const reader = readerOf({ '5': ['51'], '6': [], '7': ['71'], '8': ['81'] });
    const read = reader.mismatchesIn.getMockImplementation() ?? (() => Promise.resolve([]));
    reader.mismatchesIn.mockImplementation((storeIds) =>
      storeIds.includes('6') ? Promise.reject(new Error('unreadable')) : read(storeIds),
    );

    await expect(checkPackUnits(reader, 2)).rejects.toThrow('The packs of 1 stores could not be read');

    expect(recorded).toEqual([['order_pack_units_mismatch_orders', 3]]);
    expect(lines).toMatchObject([
      { event: 'order_ops.pack_units.mismatch', storeId: '5', codOrderId: '51' },
      { event: 'order_ops.pack_units.check_failed', storeId: '6' },
      { event: 'order_ops.pack_units.mismatch', storeId: '7', codOrderId: '71' },
      { event: 'order_ops.pack_units.mismatch', storeId: '8', codOrderId: '81' },
    ]);
  });

  it('tells what it found before the list of stores could not be read', async () => {
    const reader = readerOf({ '5': ['51'] });
    const storesAfter = (after: string) =>
      after === '0' ? Promise.resolve(['5']) : Promise.reject(new Error('unreadable'));

    await expect(checkPackUnits({ ...reader, storesAfter }, 1)).rejects.toThrow('unreadable');

    expect(recorded).toEqual([['order_pack_units_mismatch_orders', 1]]);
  });

  it('does not say that all is right when a store could not be read', async () => {
    const reader = { ...readerOf({ '5': [], '6': [] }), mismatchesIn: () => Promise.reject(new Error('unreadable')) };

    await expect(checkPackUnits(reader)).rejects.toThrow('The packs of 2 stores could not be read');

    expect(recorded).toEqual([]);
  });
});
