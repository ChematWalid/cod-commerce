import { describe, expect, it } from 'vitest';
import type { GoodsMove, PutBack } from '../../domain/goods-out';
import { lastPutBack, movementsOfReturn, returnEffectOf, shelfMovesOf } from '../../domain/return-effect';
import { countsAt, wholeCounts } from '../fakes/bucket-counts';

const AT = new Date('2026-12-28T10:00:00Z');
const line = (restockQty: number, damagedQty = 0, missingQty = 0) => ({ restockQty, damagedQty, missingQty });
const onShelf = (units: number, recountedQty = 0): PutBack => ({
  ...{ onShelf: [{ locationId: null, units }], recountedQty },
});
const NOT_PUT_BACK: PutBack = { onShelf: [], recountedQty: 0 };
const sent = (outQty: number, backQty = 0, putBack = NOT_PUT_BACK) => ({ outQty, backQty, putBack });
const move = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  movementId: '1',
  variantId: '42',
  fulfilmentId: '31',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Cancelled',
  soldAt: AT,
  shelfCounts: 0,
  isTold: false,
  places: [],
  ...change,
});

describe('what a return does to the stock of a variant', () => {
  it('puts good units on the shelf, broken ones to damaged, and notes the missing', () => {
    expect(returnEffectOf(sent(4), line(2, 1, 1))).toEqual({
      ...{ shelfDelta: 2, alreadyOnShelf: 0, damagedDelta: 1, missing: 1 },
    });
  });

  it('takes only the units that came, whatever is still out', () => {
    expect(returnEffectOf(sent(5, 1), line(1))).toMatchObject({ shelfDelta: 1, damagedDelta: 0, missing: 0 });
  });

  it.each([
    ['all good', line(2), 0],
    ['one broken', line(1, 1), -1],
    ['one missing', line(1, 0, 1), -1],
    ['all broken', line(0, 2), -2],
  ])('corrects the shelf by the difference when Vendure put both units back: %s', (_case, told, shelfDelta) => {
    expect(returnEffectOf(sent(0, 0, onShelf(2)), told).shelfDelta).toBe(shelfDelta);
  });

  it('corrects each of two returns of goods Vendure put back', () => {
    const first = returnEffectOf(sent(0, 0, onShelf(2)), line(1));
    const second = returnEffectOf(sent(0, 1, onShelf(2)), line(0, 1));

    expect([first.shelfDelta, second.shelfDelta]).toEqual([0, -1]);
  });

  it('gives units back that Vendure took back while they were not counted', () => {
    expect(returnEffectOf(sent(0), line(2)).shelfDelta).toBe(2);
  });

  it('counts only the units found on the shelf as there when a part was recounted, whatever return brings them', () => {
    const putBack = onShelf(1, 2);

    expect(returnEffectOf(sent(0, 0, putBack), line(3)).shelfDelta).toBe(2);
    const parts = [returnEffectOf(sent(0, 0, putBack), line(1)), returnEffectOf(sent(0, 1, putBack), line(2))];
    expect(parts.reduce((sum, { shelfDelta }) => sum + shelfDelta, 0)).toBe(2);
  });

  it.each([
    ['stay where they are', line(2), false, { offQty: 0, ontoQty: 0 }],
    ['leave when they are broken', line(1, 1), false, { offQty: 1, ontoQty: 0 }],
    ['all move to a named location', line(2), true, { offQty: 2, ontoQty: 2 }],
    ['move there but for the broken one', line(1, 1), true, { offQty: 2, ontoQty: 1 }],
  ])('units already on the shelf %s', (_case, told, isNamed, expected) => {
    expect(shelfMovesOf(returnEffectOf(sent(0, 0, onShelf(2)), told), isNamed)).toEqual(expected);
  });

  it('is told as one movement per place that changed', () => {
    const effect = { shelfDelta: 1, alreadyOnShelf: 0, damagedDelta: 1, missing: 1 };
    const parts = [
      { locationId: '9', units: 2, closedLocationId: '7' },
      { locationId: '8', units: -1 },
    ];

    expect(movementsOfReturn(effect, parts)).toEqual([
      {
        movement: { reason: 'return_restocked', bucket: 'shelf', direction: 'in', quantity: 2 },
        at: { locationId: '9', closedLocationId: '7' },
      },
      {
        movement: { reason: 'return_restocked', bucket: 'shelf', direction: 'out', quantity: 1 },
        at: { locationId: '8' },
      },
      { movement: { reason: 'return_damaged', bucket: 'damaged', direction: 'in', quantity: 1 }, at: {} },
      { movement: { reason: 'return_missing', bucket: 'carrier', direction: 'none', quantity: 1 }, at: {} },
    ]);
  });
});

describe('what a variant had back on the shelf when its return is heard', () => {
  const never = wholeCounts().lastShelfCounts;

  it('takes the last trip to know it', () => {
    const undispatched = move({ units: -2 });
    const uncounted = move({ units: -2, isCounted: false, unitCost: null, fulfilmentId: '32' });

    expect(lastPutBack([move(), undispatched], never)).toEqual(onShelf(2));
    expect(lastPutBack([move(), undispatched, uncounted], never)).toEqual({ onShelf: [], recountedQty: 2 });
    expect(lastPutBack([move({ fulfilmentState: 'Shipped' })], never)).toEqual(NOT_PUT_BACK);
  });

  it('takes every line of that trip', () => {
    const lines = [move({ units: -2 }), move({ units: -1 })];

    expect(lastPutBack(lines, never).onShelf.map(({ units }) => units)).toEqual([2, 1]);
  });

  it('gives units back to a location that was counted after Vendure had put them there, and to no other', () => {
    const places = [
      { locationId: '8', units: -1 },
      { locationId: '9', units: -1 },
    ];
    const moves = [move(), move({ units: -2, places })];

    expect(lastPutBack([move(), move({ units: -2 })], wholeCounts(1).lastShelfCounts).onShelf).toEqual([]);
    expect(lastPutBack(moves, countsAt({ '8': 1 }).lastShelfCounts)).toEqual({
      ...{ onShelf: [{ locationId: '9', units: 1 }], recountedQty: 1 },
    });
  });
});
