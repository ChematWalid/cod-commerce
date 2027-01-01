import { describe, expect, it } from 'vitest';
import { totalOf } from '../../domain/inventory-totals';

describe('a total of stock', () => {
  it('adds up units and value, and counts the units without a price apart', () => {
    const groups = [
      { units: 3, unitCost: 900 },
      { units: 2, unitCost: 0 },
      { units: 4, unitCost: null },
    ];

    expect(totalOf(groups)).toEqual({ units: 9, value: 2_700n, unitsWithoutPrice: 4 });
  });

  it('stays exact past what a number holds', () => {
    expect(totalOf([{ units: 2_000_000_000, unitCost: 2_000_000_001 }]).value).toBe(4_000_000_002_000_000_000n);
  });

  it('of nothing is zero', () => {
    expect(totalOf([])).toEqual({ units: 0, value: 0n, unitsWithoutPrice: 0 });
  });
});
