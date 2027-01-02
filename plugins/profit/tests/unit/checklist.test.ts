import { describe, expect, it } from 'vitest';
import { checklistOf, unpricedProductsIn } from '../../domain/checklist';
import type { ReportRow } from '../../domain/report-facts';

const unpriced = (productIds: readonly string[], isShared = false): ReportRow => ({
  ...{ line: 'stock-lost', day: '2026-12-10', category: null, amount: 0, isUnknown: true },
  ...{ unpricedProductIds: productIds, isShared },
});

describe('what is missing from a profit', () => {
  it('lists only what is there, always in one order', () => {
    expect(checklistOf({ 'refunds-owed': 1, 'missing-units': 0, 'buy-prices': 3 })).toEqual([
      { key: 'buy-prices', count: 3 },
      { key: 'refunds-owed', count: 1 },
    ]);
    expect(checklistOf({ 'refunds-owed': 0, 'missing-units': 0, 'buy-prices': 0 })).toEqual([]);
  });

  it('counts a product without a buy price once, whatever its days, and none that is not in the figures', () => {
    expect(unpricedProductsIn([unpriced(['3', '4']), unpriced(['4']), unpriced([]), unpriced(['9'], true)])).toBe(2);
  });
});
