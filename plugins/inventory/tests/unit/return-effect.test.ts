import { describe, expect, it } from 'vitest';
import type { GoodsMove } from '../../domain/goods-out';
import { movementsOfReturn, returnEffectOf, sentGoodsOf, nothingOutOf } from '../../domain/return-effect';

const AT = new Date('2026-12-28T10:00:00Z');
const line = (restockQty: number, damagedQty = 0, missingQty = 0) => ({ restockQty, damagedQty, missingQty });
const sent = (outQty: number, backQty = 0, isBackOnShelf = false) => ({ outQty, backQty, isBackOnShelf });
const move = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  variantId: '42',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Cancelled',
  soldAt: AT,
  ...change,
});

describe('what a return does to the stock of a variant', () => {
  it('puts good units on the shelf, broken ones to damaged, and notes the missing', () => {
    expect(returnEffectOf(sent(4), line(2, 1, 1))).toEqual({ shelfDelta: 2, damagedDelta: 1, missing: 1 });
  });

  it('takes only the units that came, whatever is still out', () => {
    expect(returnEffectOf(sent(5, 1), line(1))).toEqual({ shelfDelta: 1, damagedDelta: 0, missing: 0 });
  });

  it.each([
    ['all good', line(2), 0],
    ['one broken', line(1, 1), -1],
    ['one missing', line(1, 0, 1), -1],
    ['all broken', line(0, 2), -2],
  ])('corrects the shelf by the difference when Vendure put both units back: %s', (_case, told, shelfDelta) => {
    expect(returnEffectOf(sent(0, 0, true), told).shelfDelta).toBe(shelfDelta);
  });

  it('corrects each of two returns of goods Vendure put back', () => {
    const first = returnEffectOf(sent(0, 0, true), line(1));
    const second = returnEffectOf(sent(0, 1, true), line(0, 1));

    expect([first.shelfDelta, second.shelfDelta]).toEqual([0, -1]);
  });

  it('gives units back that Vendure took back while they were not counted', () => {
    expect(returnEffectOf(sent(0), line(2)).shelfDelta).toBe(2);
  });

  it('is told as one movement per place that changed', () => {
    expect(movementsOfReturn({ shelfDelta: 2, damagedDelta: 1, missing: 1 })).toEqual([
      { reason: 'return_restocked', bucket: 'shelf', direction: 'in', quantity: 2 },
      { reason: 'return_damaged', bucket: 'damaged', direction: 'in', quantity: 1 },
      { reason: 'return_missing', bucket: 'carrier', direction: 'none', quantity: 1 },
    ]);
    expect(movementsOfReturn({ shelfDelta: -1, damagedDelta: 0, missing: 0 })).toEqual([
      { reason: 'return_restocked', bucket: 'shelf', direction: 'out', quantity: 1 },
    ]);
  });
});

describe('what a variant had out when its return is heard', () => {
  it('takes the last cancellation to know whether the shelf already has the units', () => {
    const undispatched = move({ units: -2 });
    const cancelledUncounted = move({ units: -2, isCounted: false, unitCost: null });

    expect(sentGoodsOf(0, 0, [move(), undispatched])).toEqual(sent(0, 0, true));
    expect(sentGoodsOf(0, 1, [move(), undispatched, move(), cancelledUncounted])).toEqual(sent(0, 1, false));
    expect(sentGoodsOf(2, 0, [move({ fulfilmentState: 'Shipped' })])).toEqual(sent(2, 0, false));
  });

  it('keeps the price and the parcel of goods that left and were cancelled before anybody heard', () => {
    const parcel = { id: '70', dispatchedAt: AT };

    expect(nothingOutOf([move(), move({ units: -2 })], parcel)).toEqual({
      outQty: 0,
      journalledNet: 0,
      isCounted: true,
      unitCost: 900,
      parcelId: '70',
      dispatchedAt: AT,
    });
  });

  it('has no price, and is not counted, when it never left with the order', () => {
    expect(nothingOutOf([], { id: '70', dispatchedAt: AT })).toEqual({
      outQty: 0,
      journalledNet: 0,
      isCounted: false,
      unitCost: null,
      parcelId: '70',
      dispatchedAt: AT,
    });
  });
});
