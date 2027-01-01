import { describe, expect, it } from 'vitest';
import { type GoodsMove, type GoodsOut, nothingOutOf } from '../../domain/goods-out';
import { lossOf, movementsOfLoss, NOTHING_LOST } from '../../domain/lost-goods';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { countsAt, wholeCounts } from '../fakes/bucket-counts';

const AT = new Date('2026-12-28T10:00:00Z');
const parcel = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const sale: GoodsMove = {
  ...{ variantId: '42', fulfilmentId: '31', units: 3, isCounted: true, unitCost: 900 },
  ...{ fulfilmentState: 'Shipped', soldAt: AT, shelfCounts: 0, places: [], movementId: '1', isTold: false },
};
const putBack = { ...sale, units: -3, fulfilmentState: 'Cancelled' };
const out = (outQty: number, change: Partial<GoodsOut> = {}) => ({
  ...nothingOutOf([sale], parcel),
  outQty,
  ...change,
});
const back = (change: Partial<GoodsBack>): GoodsBack => ({
  ...{ returnId: '80', variantId: '42', restockedQty: 0, damagedQty: 0, missingQty: 0, missingSince: null },
  ...{ writtenOffQty: 0, shelfMoved: 0, shelfPlaces: [], damagedMoved: 0, shelfCounts: 0, damagedCounts: 0 },
  settled: [],
  ...change,
});
const figures = (journalledLost: number, journalledLostFromShelf = 0, lostEndId: string | null = '600') => ({
  ...{ journalledLost, journalledLostFromShelf, lostEndId },
});
const lostNow = { parcel, lostEndId: '600', back: [], lostPlaces: [], counts: wholeCounts() } as const;
const lossWithoutPlaces = (...[sent, found]: Parameters<typeof lossOf>) => {
  const { goods, isShelfLeftAlone } = lossOf(sent, found);
  return { goods, isShelfLeftAlone };
};

describe('the goods lost with a parcel', () => {
  it.each([
    ['all that is out', out(3), [sale], [], figures(3)],
    ['none that is not counted', out(3, { isCounted: false }), [sale], [], figures(0)],
    [
      'what no return brought back or wrote off',
      out(3),
      [sale],
      [back({ restockedQty: 1, damagedQty: 1 })],
      figures(1),
    ],
    ['a unit a return missed too', out(3), [sale], [back({ restockedQty: 2, missingQty: 1 })], figures(1)],
    ['off the shelf, what Vendure had put back', out(0), [sale, putBack], [], figures(0, 3)],
    ['not what an earlier dispatch had put back', out(3), [{ ...putBack, fulfilmentId: '30' }, sale], [], figures(3)],
  ])('are %s', (...given) => {
    const [, sent, moves, returns, expected] = given;

    expect(lossWithoutPlaces(sent, { ...lostNow, moves, back: returns })).toEqual({
      goods: expected,
      isShelfLeftAlone: false,
    });
  });

  it('leave the shelf alone once it was counted after Vendure put them back, and say so once', () => {
    const found = { ...lostNow, moves: [sale, putBack], counts: wholeCounts(1) };

    expect(lossWithoutPlaces(out(0), found)).toEqual({ goods: figures(0), isShelfLeftAlone: true });
    expect(lossWithoutPlaces(out(0, figures(0)), found)).toEqual({ goods: figures(0), isShelfLeftAlone: false });
  });

  it('come back to a shelf that nobody counted since, and not to one that was', () => {
    const lostPlaces = [{ locationId: '5', units: 3, shelfCounts: 0 }];
    const found = { ...lostNow, moves: [sale, putBack], lostEndId: null, lostPlaces };
    const counted = { ...found, counts: wholeCounts(1) };

    expect(lossWithoutPlaces(out(0, figures(0, 3)), found)).toEqual({ goods: NOTHING_LOST, isShelfLeftAlone: false });
    expect(lossWithoutPlaces(out(0, figures(0, 3)), counted)).toEqual({
      goods: figures(0, 3, null),
      isShelfLeftAlone: true,
    });
  });

  it('leave only the locations alone that were counted, and give no returned unit up twice', () => {
    const places = [
      { locationId: '8', units: -2 },
      { locationId: '9', units: -1 },
    ];
    const found = { ...lostNow, moves: [sale, { ...putBack, places }], counts: countsAt({ '8': 1 }) };

    expect(lossWithoutPlaces(out(0), found)).toEqual({ goods: figures(0, 1), isShelfLeftAlone: true });
    expect(lossWithoutPlaces(out(0), { ...found, back: [back({ restockedQty: 2 })] })).toEqual({
      goods: figures(0, 1),
      isShelfLeftAlone: false,
    });
    expect(lossOf(out(0), found).places.putBackAt).toEqual(new Map([['9', 1]]));
  });

  it('are told at the carrier while the variant is not counted, and keep what really left the shelf', () => {
    const notCounted = { ...lostNow, moves: [sale, putBack], counts: null };

    expect(lossWithoutPlaces(out(3), notCounted)).toEqual({ goods: figures(3), isShelfLeftAlone: false });
    expect(lossWithoutPlaces(out(0, figures(0, 3)), { ...notCounted, lostEndId: null })).toEqual({
      goods: figures(0, 3, null),
      isShelfLeftAlone: false,
    });
  });

  it('are told by the difference, from the carrier and from the shelf', () => {
    const told = (goods: ReturnType<typeof figures>) => ({ goods, isShelfLeftAlone: false });

    expect(movementsOfLoss(NOTHING_LOST, told(figures(2)))).toEqual([
      { reason: 'parcel_lost', bucket: 'carrier', direction: 'out', quantity: 2 },
    ]);
    expect(movementsOfLoss(figures(2), told(figures(0, 2)))).toEqual([
      { reason: 'parcel_lost_reversed', bucket: 'carrier', direction: 'in', quantity: 2 },
      { reason: 'parcel_lost', bucket: 'shelf', direction: 'out', quantity: 2 },
    ]);
    expect(movementsOfLoss(figures(2), told(figures(2)))).toEqual([]);
  });

  it.each([
    ['parcel_lost', NOTHING_LOST, figures(0)],
    ['parcel_lost_reversed', figures(0, 2), figures(0, 2, null)],
  ] as const)('note a shelf left alone as a "%s" of no units', (reason, before, goods) => {
    expect(movementsOfLoss(before, { goods, isShelfLeftAlone: true })).toEqual([
      { reason, bucket: 'shelf', direction: 'none', quantity: 0 },
    ]);
  });
});
