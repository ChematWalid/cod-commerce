import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CorrectedStockService } from '../../application/corrected-stock.service';
import { type GoodsMove, nothingOutOf } from '../../domain/goods-out';
import type { BucketCounts } from '../../domain/ports/movement-recorder.port';
import type { UnitsAtPlace } from '../../domain/locations/placed-units';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { wholeCounts } from '../fakes/bucket-counts';

const scope = { businessId: toBusinessId('7') };
const ORDER = { codOrderId: '900', storeId: '5' };
const AT = new Date('2026-12-28T10:00:00Z');
const PARCEL = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const returned: GoodsBack = {
  ...{ returnId: '80', variantId: '42', restockedQty: 2, damagedQty: 1, missingQty: 1, missingSince: AT },
  ...{ writtenOffQty: 0, shelfMoved: 2, shelfPlaces: [], damagedMoved: 1, shelfCounts: 0, damagedCounts: 0 },
  settled: [],
};
const putBack: GoodsMove = {
  ...{ variantId: '42', fulfilmentId: '31', units: -3, isCounted: true, unitCost: 900 },
  ...{ fulfilmentState: 'Cancelled', soldAt: AT, shelfCounts: 0, places: [], movementId: '1', isTold: false },
};
const taken = { journalledLost: 0, journalledLostFromShelf: 3, lostEndId: '600' };

function correcting(
  counts: BucketCounts,
  { back = [returned], lost = {}, isCounted = true, damaged = { damagedQty: 1, mendedAt: [] as UnitsAtPlace[] } } = {},
) {
  const left = [{ endId: '600', name: 'Kaftan', bucket: 'shelf' as const }];
  return new CorrectedStockService({
    orders: {
      namesOf: () => Promise.resolve(new Map([['42', 'Kaftan']])),
      parcelOf: () => Promise.resolve(PARCEL),
    },
    goods: {
      movesOf: () => Promise.resolve([putBack]),
      outOf: () => Promise.resolve(new Map([['42', { ...nothingOutOf([], PARCEL), ...lost }]])),
    },
    back: {
      ofOrder: () => Promise.resolve(back),
      ofReturns: () => Promise.resolve(back.map((row) => ({ ...row, codOrderId: '900' }))),
    },
    lost: { of: () => Promise.resolve([{ locationId: '5', units: 3, shelfCounts: 0 }]) },
    items: {
      countsOf: () => Promise.resolve(counts),
      damagedOf: () => Promise.resolve(damaged),
    },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted }) },
    journal: { leftAsCounted: () => Promise.resolve(left) },
  });
}

describe('what a corrected parcel end leaves as it was counted', () => {
  it.each([
    ['nothing while nobody counted', wholeCounts(0, 0), ['off-shelf 2', 'off-damaged 1'], []],
    ['a shelf counted since', wholeCounts(1, 0), ['off-damaged 1'], ['shelf']],
    ['damaged units counted since', wholeCounts(0, 1), ['off-shelf 2'], ['damaged']],
  ])('is, before a return is undone, %s, beside what moves', async (_case, counts, moved, buckets) => {
    const [found, ...others] = await correcting(counts).undoing(scope, '5', ['80']);

    expect(others).toEqual([]);
    expect(found?.returnId).toBe('80');
    expect(found?.moves.map(({ move, quantity }) => `${move} ${String(quantity)}`)).toEqual([
      ...moved,
      'no-longer-missing 1',
    ]);
    expect(found?.countedSince).toEqual(buckets.map((bucket) => ({ name: 'Kaftan', bucket })));
  });

  it('takes the units of two returns from the same stock, one after the other', async () => {
    const only = { shelfMoved: 0, damagedMoved: 2, missingQty: 0 };
    const back = [
      { ...returned, ...only, returnId: '81' },
      { ...returned, ...only },
    ];
    const damaged = { damagedQty: 1, mendedAt: [{ locationId: '5', units: 1 }] };
    const found = await correcting(wholeCounts(1, 0), { back, damaged }).undoing(scope, '5', ['80', '81']);

    expect(found).toEqual([
      {
        returnId: '80',
        moves: [
          { name: 'Kaftan', move: 'off-shelf', quantity: 1 },
          { name: 'Kaftan', move: 'off-damaged', quantity: 1 },
        ],
        countedSince: [],
      },
      { returnId: '81', moves: [], countedSince: [{ name: 'Kaftan', bucket: 'shelf' }] },
    ]);
  });

  it('names the shelf a loss took units off, once it was counted since', async () => {
    const lost = { back: [], lost: taken };

    expect(await correcting(wholeCounts(0, 0), lost).countedSince(scope, ORDER)).toEqual([]);
    expect(await correcting(wholeCounts(1, 0), lost).countedSince(scope, ORDER)).toEqual([
      { name: 'Kaftan', bucket: 'shelf' },
    ]);
  });

  it('names nothing of a variant that is not counted now', async () => {
    const counts = wholeCounts(1, 1);

    expect(await correcting(counts, { isCounted: false }).undoing(scope, '5', ['80'])).toEqual([]);
  });

  it.each([true, false])('names the units written off now, whether they are counted (%s) or not', async (isCounted) => {
    const back = [{ ...returned, writtenOffQty: 2 }];
    const [found] = await correcting(wholeCounts(0, 0), { back, isCounted }).undoing(scope, '5', ['80']);

    expect(found?.moves.at(-1)).toEqual({ name: 'Kaftan', move: 'no-longer-written-off', quantity: 2 });
    expect(found?.moves).toHaveLength(isCounted ? 4 : 1);
  });

  it('tells afterwards what the journal noted', async () => {
    const service = correcting(wholeCounts(0, 0));

    expect(await service.leftAsCounted(scope, ORDER)).toEqual([{ endId: '600', name: 'Kaftan', bucket: 'shelf' }]);
  });
});
