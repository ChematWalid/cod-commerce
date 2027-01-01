import { describe, expect, it } from 'vitest';
import {
  type GoodsMove,
  type GoodsOut,
  goodsOutAfter,
  nothingOutOf,
  unplacedUnitsToTell,
} from '../../domain/goods-out';
import { NEVER_COUNTED } from '../../domain/locations/shelf-counts';

const AT = new Date('2026-12-28T10:00:00Z');
const LATER = new Date('2026-12-29T10:00:00Z');
const PARCEL = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };

const sale = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  movementId: '1',
  variantId: '42',
  fulfilmentId: '31',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Shipped',
  soldAt: AT,
  shelfCounts: 0,
  isTold: false,
  places: [],
  ...change,
});
const undone = (change: Partial<GoodsMove> = {}): GoodsMove[] => [
  sale({ ...change, fulfilmentState: 'Cancelled' }),
  sale({ ...change, units: -2, fulfilmentState: 'Cancelled' }),
];
const OUT: GoodsOut = {
  outQty: 2,
  isCounted: true,
  unitCost: 900,
  parcelId: '70',
  dispatchedAt: AT,
  journalledLost: 0,
  journalledLostFromShelf: 0,
  lostEndId: null,
};
const after = (before: GoodsOut | undefined, moves: readonly GoodsMove[], parcel: typeof PARCEL | null = PARCEL) =>
  goodsOutAfter(before, moves, parcel);

describe('what of a variant is out for an order', () => {
  it('takes the units, the price at the sale and the parcel', () => {
    expect(after(undefined, [sale()])).toEqual(OUT);
  });

  it('is the same however often it is worked out', () => {
    expect(after(OUT, [sale()])).toEqual(OUT);
  });

  it('leaves out units whose carrier has not answered', () => {
    const moves = [...undone(), sale({ fulfilmentState: 'Pending' })];

    expect(after(OUT, moves)).toMatchObject({ outQty: 0 });
  });

  it('keeps the price and the parcel of goods that came back', () => {
    expect(after(OUT, undone(), null)).toEqual({ ...OUT, outQty: 0 });
  });

  it('takes the new price and parcel when goods leave again, also when both moves are heard at once', () => {
    const moves = [...undone(), sale({ unitCost: 1_000 })];
    const next = { id: '71', dispatchedAt: LATER, fulfilmentId: '32' };

    for (const before of [OUT, after(OUT, undone(), null)]) {
      expect(after(before, moves, next)).toEqual({ ...OUT, unitCost: 1_000, parcelId: '71', dispatchedAt: LATER });
    }
  });

  it('names no old parcel when goods leave again without one, also when both moves are heard at once', () => {
    const moves = [...undone(), sale({ soldAt: LATER })];

    for (const before of [OUT, after(OUT, undone(), null)]) {
      expect(after(before, moves, null)).toMatchObject({ outQty: 2, parcelId: null, dispatchedAt: LATER });
    }
  });

  it('counts uncounted units as out and tells none of them', () => {
    const uncounted = { isCounted: false, unitCost: null };

    expect(after(undefined, [sale(uncounted)])).toEqual({ ...OUT, ...uncounted });
    expect(unplacedUnitsToTell([sale(uncounted)], NEVER_COUNTED)).toBe(0);
  });

  it('sold uncounted, taken back counted, sold again: the level rose once and fell once', () => {
    const uncounted = sale({ isCounted: false, unitCost: null, fulfilmentState: 'Cancelled' });
    const back = sale({ units: -2, fulfilmentState: 'Cancelled' });

    expect(after(undefined, [uncounted, back], null)).toMatchObject({ outQty: 0 });
    expect(unplacedUnitsToTell([uncounted, back], NEVER_COUNTED)).toBe(-2);
    expect(after(undefined, [uncounted, back, sale()])).toMatchObject({ outQty: 2, isCounted: true });
    expect(unplacedUnitsToTell([uncounted, back, sale()], NEVER_COUNTED)).toBe(0);
  });

  it('sold counted, taken back uncounted: nothing is out and the level never rose', () => {
    const moves = [sale({ fulfilmentState: 'Cancelled' }), sale({ units: -2, isCounted: false, unitCost: null })];

    expect(after(OUT, moves, null)).toMatchObject({ outQty: 0 });
    expect(unplacedUnitsToTell(moves, NEVER_COUNTED)).toBe(2);
  });
});

describe('goods of which nothing is out', () => {
  it('keeps the price and the parcel of goods that left and were cancelled before anybody heard', () => {
    expect(nothingOutOf(undone(), PARCEL)).toEqual({
      outQty: 0,
      isCounted: true,
      unitCost: 900,
      parcelId: '70',
      dispatchedAt: AT,
      journalledLost: 0,
      journalledLostFromShelf: 0,
      lostEndId: null,
    });
  });

  it('has no price, and is not counted, when it never left with the order', () => {
    expect(nothingOutOf([], PARCEL)).toEqual({
      outQty: 0,
      isCounted: false,
      unitCost: null,
      parcelId: '70',
      dispatchedAt: AT,
      journalledLost: 0,
      journalledLostFromShelf: 0,
      lostEndId: null,
    });
  });
});
