import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { ReverseReturnService } from '../../application/reverse-return.service';
import { netPerPlace } from '../../domain/locations/placed-units';
import { nothingOutOf } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { wholeCounts } from '../fakes/bucket-counts';
import { MAIN_LOCATION } from '../fakes/location-rows';
import { DEPOT, LocationWorld } from '../fakes/location-world';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const PARCEL = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
const SOLD = {
  ...{ variantId: '41', fulfilmentId: '31', fulfilmentState: 'Shipped', units: 1, isCounted: true },
  ...{ unitCost: 900, soldAt: AT, shelfCounts: 0, places: [], movementId: '1', isTold: false },
};
const rowOf = (returnId: string, moved: Partial<GoodsBack> = {}): GoodsBack => ({
  ...{ returnId, variantId: '42', restockedQty: 2, damagedQty: 1, missingQty: 1, missingSince: AT },
  ...{ writtenOffQty: 0, shelfMoved: 2, shelfPlaces: [], damagedMoved: 1, shelfCounts: 0, damagedCounts: 0 },
  settled: [],
  ...moved,
});

function reversalWorld({ isCounted = true, damaged = 1, shelfCounts = 0, mended = 0, moved = {} } = {}) {
  let rows = [rowOf('80', moved), rowOf('81', moved)];
  let mendedAt = mended === 0 ? [] : [{ locationId: MAIN_LOCATION.id, units: mended }];
  const locationWorld = new LocationWorld();
  const main = locationWorld.opened();
  const calls: string[] = [];
  const journal: MovementDraft[] = [];
  const called = <T>(name: string, answer: T): Promise<T> => {
    calls.push(name);
    return Promise.resolve(answer);
  };
  const service = new ReverseReturnService({
    orders: { sync: (_scope, _order, ids) => called(`sync ${ids.join()}`, undefined) },
    locks: {
      order: () =>
        called('order', {
          ...{ names: new Map([['42', 'Kaftan']]), lostEndId: null, place: 'away', hasReachedBuyer: false },
        }),
      dispatchedParcel: () => called('parcel', PARCEL),
      stock: (_scope, ids) => called(`stock ${[...new Set(ids)].join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () => Promise.resolve([SOLD]),
      outOf: () => Promise.resolve(new Map([['42', { ...nothingOutOf([], PARCEL), unitCost: 900 }]])),
    },
    back: {
      ofOrder: () => Promise.resolve(rows),
      reverse: (_scope, _order, returnId) => {
        rows = rows.filter((row) => row.returnId !== returnId);
        return called(`reverse ${returnId}`, undefined);
      },
    },
    items: {
      countsOf: () => Promise.resolve(wholeCounts(shelfCounts)),
      damagedOf: () => Promise.resolve({ damagedQty: damaged, mendedAt }),
      mended: (_scope, _item, taken) => {
        mendedAt = [...netPerPlace([...mendedAt, taken])].map(([locationId, units]) => ({ locationId, units }));
        return called(`mended ${String(taken.units)}`, undefined);
      },
    },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted }) },
    placer: new ShelfPlacer({
      locations: locationWorld.stored,
      book: locationWorld.book,
      origins: { of: () => Promise.resolve(null) },
    }),
    movements: {
      record: (_scope, draft) => {
        journal.push(draft);
        return Promise.resolve();
      },
    },
    packaging: { lockAll: (_scope, orders) => called(`packaging of ${String(orders.length)}`, undefined) },
  });
  const undo = (...returnIds: string[]) =>
    service.apply(
      scope,
      returnIds.map((returnId) => ({ codOrderId: '900', storeId: '5', returnId, endId: '600', at: AT })),
    );
  return { undo, calls, journal, locationWorld, main, rowsNow: () => rows };
}

describe('stock undoing a return that never happened', () => {
  it('moves back what that return moved, once, and leaves the other', async () => {
    const world = reversalWorld();

    await world.undo('80');
    await world.undo('80');

    expect(world.journal.map(({ bucket, direction, quantity }) => [bucket, direction, quantity])).toEqual([
      ['shelf', 'out', 2],
      ['damaged', 'out', 1],
      ['carrier', 'none', 1],
    ]);
    expect(world.journal[0]).toMatchObject({
      item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'SKU-42' },
      reason: 'return_reversed',
      unitCost: 900,
      links: { codOrderId: '900', parcelId: '70', returnId: '80', endId: '600', locationId: world.main },
    });
    expect(world.rowsNow().map(({ returnId }) => returnId)).toEqual(['81']);
  });

  it('works out a loss again once the units of the return are out', async () => {
    const { undo, calls } = reversalWorld();

    await undo('80');

    expect(calls.slice(4)).toEqual(['order', 'sync 42', 'reverse 80', 'stock 42', 'sync 42']);
  });

  it('locks every order, then every parcel, then all their stock and all their packaging at once, before it undoes the first', async () => {
    const { undo, calls } = reversalWorld();

    await undo('80', '81');

    expect(calls.slice(0, 7)).toEqual([
      ...['order', 'order', 'parcel', 'parcel', 'stock 41,42', 'packaging of 2', 'order'],
    ]);
    expect(calls.filter((call) => call.startsWith('reverse'))).toEqual(['reverse 80', 'reverse 81']);
  });

  it('leaves a shelf alone that was counted since, and notes it under the end that was corrected', async () => {
    const world = reversalWorld({ shelfCounts: 1 });

    await world.undo('80');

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

    await world.undo(first);
    await world.undo(first);
    await world.undo(second);

    expect(
      world.journal.map(({ links, bucket, direction, quantity }) => [links.returnId, bucket, direction, quantity]),
    ).toEqual([
      [first, 'shelf', 'out', 2],
      [second, 'shelf', 'none', 0],
    ]);
    expect(world.calls.filter((call) => call.startsWith('mended'))).toEqual(['mended -2']);
  });

  it('takes units found since the return off the shelf they were put on, and those written off are no longer', async () => {
    const found = { outcome: 'restock', quantity: 1, isCounted: true, locationId: '101' } as const;
    const lost = { ...found, outcome: 'written-off', locationId: null } as const;
    const counts = { shelfCounts: 1, damagedCounts: 0 };
    const settled = [
      { ...found, ...counts, journalledLost: 0 },
      { ...lost, ...counts, journalledLost: 1 },
    ];
    const moved = { restockedQty: 3, missingQty: 0, writtenOffQty: 1, settled };
    const world = reversalWorld({ shelfCounts: 1, moved });
    world.locationWorld.locations.set('101', { ...MAIN_LOCATION, id: '101', holdsRest: false, isDefault: false });
    world.locationWorld.onHand.set('42', 9);
    world.locationWorld.unitsAt('42', '101', 1);

    await world.undo('80');

    expect(
      world.journal.map(({ bucket, direction, quantity, links }) => [bucket, direction, quantity, links.locationId]),
    ).toEqual([
      ['shelf', 'out', 1, '101'],
      ['shelf', 'none', 0, undefined],
      ['damaged', 'out', 1, undefined],
      ['carrier', 'in', 1, undefined],
    ]);
  });

  it('moves no stock of a variant that is no longer counted', async () => {
    const { undo, journal, rowsNow } = reversalWorld({ isCounted: false });

    await undo('80');

    expect([journal, rowsNow().length]).toEqual([[], 1]);
  });

  it('journals back the loss of units written off while it was counted', async () => {
    const lost = { outcome: 'written-off', quantity: 2, isCounted: true, journalledLost: 2, locationId: null } as const;
    const settled = [{ ...lost, shelfCounts: 0, damagedCounts: 0 }];
    const { undo, journal } = reversalWorld({ isCounted: false, moved: { writtenOffQty: 2, settled } });

    await undo('80');

    expect(journal).toMatchObject([{ reason: 'return_reversed', bucket: 'carrier', direction: 'in', quantity: 2 }]);
  });

  describe('at the locations it used', () => {
    const placed = ({ journal }: { readonly journal: readonly MovementDraft[] }) =>
      journal
        .filter(({ bucket }) => bucket === 'shelf')
        .map(({ direction, quantity, links }) => [direction, quantity, links.locationId]);

    it('takes the units from where they went, and what is gone from there from the rest', async () => {
      const moved = { shelfPlaces: [{ locationId: '101', units: 2 }] };
      const world = reversalWorld({ moved });
      world.locationWorld.locations.set('101', { ...MAIN_LOCATION, id: '101', holdsRest: false, isDefault: false });
      world.locationWorld.onHand.set('42', 9);
      world.locationWorld.unitsAt('42', '101', 1);

      await world.undo('80');

      expect(placed(world)).toEqual([
        ['out', 1, '101'],
        ['out', 1, world.main],
      ]);
    });

    it('gives units it had taken off the shelf back to where they were, or to the default once that closed', async () => {
      const moved = { shelfMoved: -2, damagedMoved: 2, shelfPlaces: [{ locationId: '101', units: -2 }] };
      for (const isOpen of [true, false]) {
        const world = reversalWorld({ damaged: 2, moved });
        const depot = { ...MAIN_LOCATION, ...DEPOT, id: '101', holdsRest: false, isDefault: false, isOpen };
        world.locationWorld.locations.set('101', depot);

        await world.undo('80');

        expect(placed(world)).toEqual([['in', 2, isOpen ? '101' : world.main]]);
        expect(world.journal[0]?.links.closedLocationId).toBe(isOpen ? undefined : '101');
      }
    });

    it('takes the units of a return from before there were locations from the rest', async () => {
      const world = reversalWorld();

      await world.undo('80');

      expect(placed(world)).toEqual([['out', 2, world.main]]);
    });
  });
});
