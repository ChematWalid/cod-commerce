import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ReverseReturnService } from '../../application/reverse-return.service';
import { nothingOutOf } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const PARCEL = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const rowOf = (returnId: string, moved: Partial<GoodsBack> = {}): GoodsBack => ({
  ...{ returnId, variantId: '42', restockedQty: 2, damagedQty: 1, missingQty: 1, missingSince: AT },
  ...{ writtenOffQty: 0, shelfMoved: 2, damagedMoved: 1, shelfCounts: 0, damagedCounts: 0 },
  ...moved,
});

function reversalWorld({ isCounted = true, damaged = 1, shelfCounts = 0, mended = 0, moved = {} } = {}) {
  let rows = [rowOf('80', moved), rowOf('81', moved)];
  let mendedSinceCount = mended;
  const calls: string[] = [];
  const keys = new Set<string>();
  const journal: MovementDraft[] = [];
  const called = <T>(name: string, answer: T): Promise<T> => {
    calls.push(name);
    return Promise.resolve(answer);
  };
  const service = new ReverseReturnService({
    orders: { sync: (_scope, _order, ids) => called(`sync ${ids.join()}`, undefined) },
    keys: {
      claim: (_scope, _storeId, key) => {
        const isNew = !keys.has(key);
        keys.add(key);
        return called(`claim ${key}`, isNew);
      },
    },
    locks: {
      order: () => called('order', { names: new Map([['42', 'Kaftan']]), lostEndId: null, place: 'away' }),
      dispatchedParcel: () => called('parcel', PARCEL),
      stock: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: { outOf: () => Promise.resolve(new Map([['42', { ...nothingOutOf([], PARCEL), unitCost: 900 }]])) },
    back: {
      ofOrder: () => Promise.resolve(rows),
      reverse: (_scope, _order, returnId) => {
        rows = rows.filter((row) => row.returnId !== returnId);
        return called(`reverse ${returnId}`, undefined);
      },
    },
    items: {
      countsOf: () => Promise.resolve({ shelf: shelfCounts, damaged: 0 }),
      damagedOf: () => Promise.resolve({ damagedQty: damaged, mendedSinceCount }),
      mended: (_scope, _item, quantity) => {
        mendedSinceCount += quantity;
        return called(`mended ${String(quantity)}`, undefined);
      },
    },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted }) },
    movements: {
      record: (_scope, draft) => {
        journal.push(draft);
        return Promise.resolve();
      },
    },
  });
  const hear = (returnId: string) =>
    service.apply(scope, { codOrderId: '900', storeId: '5', returnId, endId: '600', at: AT });
  return { hear, calls, keys, journal, rowsNow: () => rows };
}

describe('stock undoing a return that never happened', () => {
  it('moves back what that return moved, once, and leaves the other', async () => {
    const world = reversalWorld();

    await world.hear('80');
    await world.hear('80');

    expect(world.journal.map(({ bucket, direction, quantity }) => [bucket, direction, quantity])).toEqual([
      ['shelf', 'out', 2],
      ['damaged', 'out', 1],
      ['carrier', 'none', 1],
    ]);
    expect(world.journal[0]).toMatchObject({
      item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'SKU-42' },
      reason: 'return_reversed',
      unitCost: 900,
      links: { codOrderId: '900', parcelId: '70', returnId: '80', endId: '600' },
    });
    expect(world.rowsNow().map(({ returnId }) => returnId)).toEqual(['81']);
  });

  it('locks as every stock event does, and works out a loss again once the units are out', async () => {
    const { hear, calls } = reversalWorld();

    await hear('80');

    expect(calls).toEqual([
      ...['order', 'sync 42', 'claim return.reversed:80', 'claim return.processed:80'],
      ...['reverse 80', 'sync 42'],
    ]);
  });

  it('heard before its return, moves nothing and makes the return count for nothing', async () => {
    const { hear, keys, journal } = reversalWorld();

    await hear('99');

    expect(journal).toEqual([]);
    expect([...keys]).toEqual(['return.reversed:99', 'return.processed:99']);
  });

  it('leaves a shelf alone that was counted since, and notes it under the end that was corrected', async () => {
    const world = reversalWorld({ shelfCounts: 1 });

    await world.hear('80');

    expect(world.journal[0]).toMatchObject({
      ...{ reason: 'return_reversed', bucket: 'shelf', direction: 'none', quantity: 0 },
      links: { endId: '600' },
    });
    expect(world.journal[1]).toMatchObject({ bucket: 'damaged', direction: 'out', quantity: 1 });
  });

  it.each([
    ['80', '81'],
    ['81', '80'],
  ])('takes units moved to the shelf since its count off it once, for %s and then %s', async (first, second) => {
    const moved = { shelfMoved: 0, damagedMoved: 2, missingQty: 0 };
    const world = reversalWorld({ damaged: 0, shelfCounts: 1, mended: 2, moved });

    await world.hear(first);
    await world.hear(first);
    await world.hear(second);

    expect(
      world.journal.map(({ links, bucket, direction, quantity }) => [links.returnId, bucket, direction, quantity]),
    ).toEqual([
      [first, 'shelf', 'out', 2],
      [second, 'shelf', 'none', 0],
    ]);
    expect(world.calls.filter((call) => call.startsWith('mended'))).toEqual(['mended -2']);
  });

  it('moves no stock of a variant that is no longer counted', async () => {
    const { hear, journal, rowsNow } = reversalWorld({ isCounted: false });

    await hear('80');

    expect([journal, rowsNow().length]).toEqual([[], 1]);
  });
});
