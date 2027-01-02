import { describe, expect, it } from 'vitest';
import { checklistOf, isAnyUnpriced, unpricedIn } from '../../domain/checklist';
import type { ReportRow } from '../../domain/report-facts';

const unpriced = (
  productIds: readonly (string | null)[],
  isShared = false,
  unpricedPackagingIds: readonly string[] = [],
): ReportRow => ({
  ...{ line: 'stock-lost', day: '2026-12-10', category: null, amount: 0 },
  ...{ unpricedProductIds: productIds, unpricedPackagingIds, isShared },
});

describe('what is missing from a profit', () => {
  it('lists only what is there, always in one order', () => {
    const nothing = {
      ...{ 'refunds-owed': 0, 'missing-units': 0, 'fixed-costs': 0 },
      'buy-prices': { products: 0, packagings: 0 },
    };
    const prices = { products: 3, packagings: 0 };

    expect(checklistOf({ ...nothing, 'refunds-owed': 1, 'fixed-costs': 1, 'buy-prices': prices })).toEqual([
      { key: 'buy-prices', count: 3 },
      { key: 'fixed-costs', count: 1 },
      { key: 'refunds-owed', count: 1 },
    ]);
    expect(checklistOf(nothing)).toEqual([]);
  });

  it('says how many of the missing buy prices are of packaging', () => {
    const counts = { 'refunds-owed': 0, 'missing-units': 0, 'fixed-costs': 0 };

    expect(checklistOf({ ...counts, 'buy-prices': { products: 1, packagings: 2 } })).toEqual([
      { key: 'buy-prices', count: 3, packagings: 2 },
    ]);
  });

  it('counts a product without a buy price once, whatever its days, and none that is not in the figures', () => {
    const rows = [unpriced(['3', '4']), unpriced(['4']), unpriced([]), unpriced(['9'], true, ['8'])];

    expect(unpricedIn(rows)).toEqual({ products: 2, packagings: 0 });
  });

  it('counts what has no price and no known product as one thing more', () => {
    expect(unpricedIn([unpriced([null])]).products).toBe(1);
    expect(unpricedIn([unpriced(['3', null]), unpriced([null]), unpriced([null], true)]).products).toBe(2);
  });

  it('counts packaging without a buy price once, apart from the products', () => {
    const rows = [unpriced([], false, ['7']), unpriced(['7'], false, ['7', '8'])];

    expect(unpricedIn(rows)).toEqual({ products: 1, packagings: 2 });
    expect([isAnyUnpriced([unpriced([], false, ['7'])]), isAnyUnpriced([unpriced([])])]).toEqual([true, false]);
  });
});
