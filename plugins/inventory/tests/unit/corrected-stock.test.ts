import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CorrectedStockService } from '../../application/corrected-stock.service';
import { type GoodsMove, nothingOutOf } from '../../domain/goods-out';
import type { BucketCounts } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';

const scope = { businessId: toBusinessId('7') };
const ORDER = { codOrderId: '900', storeId: '5' };
const AT = new Date('2026-12-28T10:00:00Z');
const PARCEL = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const returned: GoodsBack = {
  ...{ returnId: '80', variantId: '42', restockedQty: 2, damagedQty: 1, missingQty: 1, missingSince: AT },
  ...{ writtenOffQty: 0, shelfMoved: 2, damagedMoved: 1, shelfCounts: 0, damagedCounts: 0 },
};
const putBack: GoodsMove = {
  ...{ variantId: '42', fulfilmentId: '31', units: -3, isCounted: true, unitCost: 900 },
  ...{ fulfilmentState: 'Cancelled', soldAt: AT, shelfCounts: 0 },
};
const taken = { journalledLost: 0, journalledLostFromShelf: 3, lostEndId: '600' };

function correcting(counts: BucketCounts, { back = [returned], lost = {}, isCounted = true } = {}) {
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
    back: { ofOrder: () => Promise.resolve(back) },
    items: {
      countsOf: () => Promise.resolve(counts),
      damagedOf: () => Promise.resolve({ damagedQty: 1, mendedSinceCount: 0 }),
    },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted }) },
    journal: { leftAsCounted: () => Promise.resolve(left) },
  });
}

describe('what a corrected parcel end leaves as it was counted', () => {
  it.each([
    ['nothing while nobody counted', { shelf: 0, damaged: 0 }, []],
    ['a shelf counted since', { shelf: 1, damaged: 0 }, ['shelf']],
    ['damaged units counted since', { shelf: 0, damaged: 1 }, ['damaged']],
  ])('is, before a return is undone, %s', async (_case, counts, buckets) => {
    const found = await correcting(counts).countedSince(scope, ORDER);

    expect(found).toEqual(buckets.map((bucket) => ({ returnId: '80', name: 'Kaftan', bucket })));
  });

  it('names the shelf a loss took units off, once it was counted since', async () => {
    const lost = { back: [], lost: taken };

    expect(await correcting({ shelf: 0, damaged: 0 }, lost).countedSince(scope, ORDER)).toEqual([]);
    expect(await correcting({ shelf: 1, damaged: 0 }, lost).countedSince(scope, ORDER)).toEqual([
      { returnId: null, name: 'Kaftan', bucket: 'shelf' },
    ]);
  });

  it('names nothing of a variant that is not counted now', async () => {
    const counts = { shelf: 1, damaged: 1 };

    expect(await correcting(counts, { isCounted: false }).countedSince(scope, ORDER)).toEqual([]);
  });

  it('tells afterwards what the journal noted', async () => {
    const service = correcting({ shelf: 0, damaged: 0 });

    expect(await service.leftAsCounted(scope, ORDER)).toEqual([{ endId: '600', name: 'Kaftan', bucket: 'shelf' }]);
  });
});
