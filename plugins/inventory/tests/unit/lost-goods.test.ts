import { describe, expect, it } from 'vitest';
import { type GoodsMove, nothingOutOf } from '../../domain/goods-out';
import { lostGoodsOf, movementsOfLoss, NOTHING_LOST } from '../../domain/lost-goods';
import type { GoodsBack } from '../../domain/ports/return-stock.port';

const AT = new Date('2026-12-28T10:00:00Z');
const parcel = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const sale: GoodsMove = {
  ...{ variantId: '42', fulfilmentId: '31', units: 3, isCounted: true, unitCost: 900 },
  ...{ fulfilmentState: 'Shipped', soldAt: AT },
};
const putBack = { ...sale, units: -3, fulfilmentState: 'Cancelled' };
const out = (outQty: number, isCounted = true) => ({ ...nothingOutOf([sale], parcel), outQty, isCounted });
const back = (change: Partial<GoodsBack>): GoodsBack => ({
  ...{ returnId: '80', variantId: '42', restockedQty: 0, damagedQty: 0, missingQty: 0, missingSince: null },
  ...{ writtenOffQty: 0, shelfMoved: 0, damagedMoved: 0 },
  ...change,
});
const lost = (journalledLost: number, journalledLostFromShelf = 0) => ({ journalledLost, journalledLostFromShelf });

describe('the goods lost with a parcel', () => {
  it.each([
    ['all that is out', out(3), [sale], [], lost(3)],
    ['none that is not counted', out(3, false), [sale], [], NOTHING_LOST],
    ['what no return brought back or wrote off', out(3), [sale], [back({ restockedQty: 1, damagedQty: 1 })], lost(1)],
    ['a unit a return missed too', out(3), [sale], [back({ restockedQty: 2, missingQty: 1 })], lost(1)],
    ['off the shelf, what Vendure had put back', out(0), [sale, putBack], [], lost(0, 3)],
    ['not what an earlier dispatch had put back', out(3), [{ ...putBack, fulfilmentId: '30' }, sale], [], lost(3)],
  ])('are %s', (...given) => {
    const [, sent, moves, returns, expected] = given;

    expect(lostGoodsOf(sent, { moves, back: returns, parcel })).toEqual(expected);
  });

  it('are told by the difference, from the carrier and from the shelf', () => {
    expect(movementsOfLoss(NOTHING_LOST, lost(2))).toEqual([
      { reason: 'parcel_lost', bucket: 'carrier', direction: 'out', quantity: 2 },
    ]);
    expect(movementsOfLoss(lost(2), lost(0, 2))).toEqual([
      { reason: 'parcel_lost_reversed', bucket: 'carrier', direction: 'in', quantity: 2 },
      { reason: 'parcel_lost', bucket: 'shelf', direction: 'out', quantity: 2 },
    ]);
    expect(movementsOfLoss(lost(2), lost(2))).toEqual([]);
  });
});
