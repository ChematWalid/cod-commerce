import type { StockSheetResult } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS as M } from '../../domain/constants';
import { SheetChangedError } from '../../domain/errors';
import { SheetSignals } from '../../infrastructure/sheet.signals';

const SHEET = { businessId: '9', storeId: '5', sheetId: '31' };
const RESULT: StockSheetResult = {
  appliedCount: 3,
  unchangedCount: 2,
  leftCount: 0,
  nextAfter: null,
  problems: [{ row: 4, variantId: '42', sku: 'KAF-1', name: 'Kaftan', problem: 'quantity' }],
};

const rows: [string, number, Attributes][] = [];
const durations: [string, Attributes][] = [];
const lines: unknown[] = [];

beforeEach(() => {
  rows.length = 0;
  durations.length = 0;
  lines.length = 0;
  vi.spyOn(metrics, 'getMeter').mockReturnValue({
    createCounter: (name: string) => ({ add: (value: number, on: Attributes) => rows.push([name, value, on]) }),
    createHistogram: (name: string) => ({ record: (_: number, on: Attributes) => durations.push([name, on]) }),
  } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => void lines.push(JSON.parse(line)));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('stock sheet signals', () => {
  it('counts the rows of a confirmed part by outcome, times it, and logs ids and counts only', async () => {
    const result = await new SheetSignals().confirming(SHEET, () => Promise.resolve(RESULT));

    expect(result).toBe(RESULT);
    expect(rows).toEqual([
      [M.sheetRows, 3, { outcome: 'applied' }],
      [M.sheetRows, 2, { outcome: 'unchanged' }],
      [M.sheetRows, 1, { outcome: 'refused' }],
    ]);
    expect(durations).toEqual([[M.sheetDuration, { step: 'confirm', outcome: 'ok' }]]);
    expect(lines).toEqual([
      { event: 'inventory.sheet_applied', ...SHEET, applied: 3, unchanged: 2, refused: 1, left: 0 },
    ]);
  });

  it('times a preview and counts no row for it', async () => {
    await new SheetSignals().previewing(() => Promise.resolve('seen'));

    expect(durations).toEqual([[M.sheetDuration, { step: 'preview', outcome: 'ok' }]]);
    expect([rows, lines]).toEqual([[], []]);
  });

  it.each([
    ['refused', new SheetChangedError()],
    ['failed', new Error('database gone')],
  ])('times a confirm that is %s and passes the error on', async (outcome, error) => {
    await expect(new SheetSignals().confirming(SHEET, () => Promise.reject(error))).rejects.toBe(error);

    expect(durations).toEqual([[M.sheetDuration, { step: 'confirm', outcome }]]);
    expect([rows, lines]).toEqual([[], []]);
  });
});
