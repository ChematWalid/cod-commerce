import { describe, expect, it } from 'vitest';
import { checklistOf, unpricedProductsIn } from '../../domain/checklist';
import type { ReportRow } from '../../domain/report-facts';

const unpriced = (productIds: readonly (string | null)[], isShared = false): ReportRow => ({
  ...{ line: 'stock-lost', day: '2026-12-10', category: null, amount: 0 },
  ...{ unpricedProductIds: productIds, isShared },
});

describe('what is missing from a profit', () => {
  it('lists only what is there, always in one order', () => {
    const nothing = { 'refunds-owed': 0, 'missing-units': 0, 'fixed-costs': 0, 'buy-prices': 0 };

    expect(checklistOf({ ...nothing, 'refunds-owed': 1, 'fixed-costs': 1, 'buy-prices': 3 })).toEqual([
      { key: 'buy-prices', count: 3 },
      { key: 'fixed-costs', count: 1 },
      { key: 'refunds-owed', count: 1 },
    ]);
    expect(checklistOf(nothing)).toEqual([]);
  });

  it('counts a product without a buy price once, whatever its days, and none that is not in the figures', () => {
    expect(unpricedProductsIn([unpriced(['3', '4']), unpriced(['4']), unpriced([]), unpriced(['9'], true)])).toBe(2);
  });

  it('counts what has no price and no known product as one thing more', () => {
    expect(unpricedProductsIn([unpriced([null])])).toBe(1);
    expect(unpricedProductsIn([unpriced(['3', null]), unpriced([null]), unpriced([null], true)])).toBe(2);
  });
});
