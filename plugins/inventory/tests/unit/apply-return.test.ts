import { type ReturnLine, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { ApplyReturnService } from '../../application/apply-return.service';
import type { GoodsMove, GoodsOut } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';
import { DEPOT, LocationWorld } from '../fakes/location-world';
import { left } from '../fakes/order-world';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const OUT: GoodsOut = {
  outQty: 4,
  isCounted: true,
  unitCost: 900,
  parcelId: '70',
  dispatchedAt: AT,
  journalledLost: 0,
  journalledLostFromShelf: 0,
  lostEndId: null,
};
const lineOf = (change: Partial<ReturnLine> = {}): ReturnLine => ({
  productId: '1',
  variantId: '42',
  restockQty: 2,
  damagedQty: 1,
  missingQty: 1,
  ...change,
});
const back = (returnId: string, change: Partial<GoodsBack> = {}): GoodsBack => ({
  returnId,
  variantId: '42',
  restockedQty: 2,
  damagedQty: 1,
  missingQty: 1,
  writtenOffQty: 0,
  missingSince: AT,
  shelfMoved: 2,
  shelfPlaces: [{ locationId: '5', units: 2 }],
  damagedMoved: 1,
  shelfCounts: 3,
  damagedCounts: 1,
  ...change,
});

class ReturnWorld {
  readonly calls: string[] = [];
  readonly out = new Map<string, GoodsOut>([['42', OUT]]);
  readonly back: GoodsBack[] = [];
  readonly journal: MovementDraft[] = [];
  readonly items = new Set(['42']);
  readonly counted = new Set(['42']);
  moves: GoodsMove[] = [];
  heardBySync: ReadonlyMap<string, GoodsOut> = new Map();
  readonly origins = new Map<string, string>();
  readonly locationWorld = new LocationWorld();
  readonly main = this.locationWorld.opened();
  private readonly service = new ApplyReturnService({
    placer: new ShelfPlacer({
      locations: this.locationWorld.stored,
      book: this.locationWorld.book,
      origins: { of: (_scope, parcelId) => Promise.resolve(this.origins.get(parcelId) ?? null) },
    }),
    orders: {
      sync: (_scope, _order, returned) => {
        this.heardBySync.forEach((goods, variantId) => this.out.set(variantId, goods));
        return this.called(`sync with ${returned.join()}`, undefined);
      },
    },
    locks: {
      order: () => this.called('order', { names: new Map([['42', 'Kaftan']]), lostEndId: null, place: 'back' }),
      dispatchedParcel: () => this.called('parcel', { id: '70', dispatchedAt: AT, fulfilmentId: '31' }),
      stock: (_scope, ids) => this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () => Promise.resolve(this.moves),
      outOf: () => Promise.resolve(new Map(this.out)),
      start: (_scope, _order, variantId, goods) => {
        this.out.set(variantId, goods);
        return Promise.resolve();
      },
    },
    back: {
      ofOrder: () => Promise.resolve([...this.back]),
      add: (_scope, _order, goods) => {
        this.back.push(goods);
        return Promise.resolve();
      },
    },
    items: {
      countsOf: (_scope, { variantId }) => Promise.resolve(this.items.has(variantId) ? { shelf: 3, damaged: 1 } : null),
    },
    shelf: {
      variantOf: (_scope, variantId) => Promise.resolve({ productId: '1', isCounted: this.counted.has(variantId) }),
    },
    movements: {
      record: (_scope, draft) => {
        this.journal.push(draft);
        return Promise.resolve();
      },
    },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
  });

  arrived = (returnId: string, ...lines: ReturnLine[]) => this.arrivedAt(null, returnId, ...lines);

  arrivedAt = (locationId: string | null, returnId: string, ...lines: ReturnLine[]) =>
    this.service.apply(scope, { codOrderId: '900', storeId: '5', returnId, parcelId: '71', at: AT, lines, locationId });

  broughtBack = (returnId: string, ...lines: ReturnLine[]) =>
    this.service.apply(scope, { codOrderId: '900', storeId: '5', returnId, parcelId: null, at: AT, lines });

  placed = () => this.journal.map(({ bucket, quantity, links }) => [bucket, quantity, links.locationId]);

  told = () => this.journal.map(({ reason, direction, quantity }) => [reason, direction, quantity]);

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }
}

describe('stock taking back a processed return', () => {
  it('records where the units went, at the price they left with, for the return and the parcel that brought them', async () => {
    const world = new ReturnWorld();

    await world.arrived('80', lineOf());

    expect(world.told()).toEqual([
      ['return_restocked', 'in', 2],
      ['return_damaged', 'in', 1],
      ['return_missing', 'none', 1],
    ]);
    expect(world.journal[0]).toEqual({
      item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'SKU-42' },
      reason: 'return_restocked',
      bucket: 'shelf',
      direction: 'in',
      quantity: 2,
      unitCost: 900,
      links: { codOrderId: '900', parcelId: '71', returnId: '80', locationId: '5' },
      actorId: null,
    });
    expect(world.back).toEqual([back('80')]);
  });

  it('counts each return of an order', async () => {
    const world = new ReturnWorld();

    await world.arrived('80', lineOf({ damagedQty: 0, missingQty: 0 }));
    await world.arrived('81', lineOf({ restockQty: 1, damagedQty: 0, missingQty: 1 }));

    expect(world.told()).toEqual([
      ['return_restocked', 'in', 2],
      ['return_restocked', 'in', 1],
      ['return_missing', 'none', 1],
    ]);
    expect(world.back).toEqual([
      back('80', { damagedQty: 0, missingQty: 0, missingSince: null, damagedMoved: 0 }),
      back('81', {
        restockedQty: 1,
        damagedQty: 0,
        missingQty: 1,
        shelfMoved: 1,
        shelfPlaces: [{ locationId: '5', units: 1 }],
        damagedMoved: 0,
      }),
    ]);
  });

  it('follows the order first, then takes its locks in order, the stock last', async () => {
    const world = new ReturnWorld();
    world.out.clear();
    world.heardBySync = new Map([['42', OUT]]);

    await world.arrived('80', lineOf());

    expect(world.calls).toEqual(['sync with 42', 'order', 'parcel', 'stock 42', 'settle back']);
    expect(world.journal[0]?.unitCost).toBe(900);
  });

  it.each<[string, (world: ReturnWorld) => void]>([
    ['without inventory', (world) => world.items.delete('42')],
    ['no longer counted', (world) => world.counted.delete('42')],
  ])('keeps the figures of a variant %s, and moves and journals nothing', async (_case, change) => {
    const world = new ReturnWorld();
    change(world);

    await world.arrived('80', lineOf());

    expect([world.journal, world.back]).toEqual([
      [],
      [back('80', { shelfMoved: 0, shelfPlaces: [], damagedMoved: 0, shelfCounts: 0, damagedCounts: 0 })],
    ]);
  });

  it("takes a product that is on none of the order's lines, as one sold inside a pack", async () => {
    const world = new ReturnWorld();
    world.items.add('43');
    world.counted.add('43');

    await world.arrived('80', lineOf({ variantId: '43', damagedQty: 0, missingQty: 0 }));

    expect(world.told()).toEqual([['return_restocked', 'in', 2]]);
    expect(world.journal[0]?.item).toEqual({ storeId: '5', variantId: '43', name: 'SKU-43', sku: 'SKU-43' });
    expect(world.back).toMatchObject([{ variantId: '43', restockedQty: 2, shelfMoved: 2 }]);
  });

  it('gives back only what Vendure did not: cancelled after the dispatch, then returned one broken of two', async () => {
    const world = new ReturnWorld();
    const goods = { variantId: '42', fulfilmentId: '31', units: 2, isCounted: true, unitCost: 900 };
    const sale = {
      ...goods,
      fulfilmentState: 'Cancelled',
      soldAt: AT,
      shelfCounts: 3,
      places: [],
      movementId: '1',
      isTold: false,
    };
    world.moves = [sale, { ...sale, units: -2 }];
    world.out.clear();

    await world.arrived('80', lineOf({ restockQty: 1, damagedQty: 1, missingQty: 0 }));

    expect(world.told()).toEqual([
      ['return_restocked', 'out', 1],
      ['return_damaged', 'in', 1],
    ]);
    expect(world.out.get('42')).toMatchObject({ outQty: 0, unitCost: 900, parcelId: '70' });
    const figures = { restockedQty: 1, damagedQty: 1, missingQty: 0, missingSince: null };
    expect(world.back).toEqual([
      back('80', { ...figures, shelfMoved: -1, shelfPlaces: [{ locationId: '5', units: -1 }], damagedMoved: 1 }),
    ]);
  });

  it('takes units of goods nobody saw leave to the shelf without a price, and keeps what each return moved', async () => {
    const world = new ReturnWorld();
    world.out.clear();

    await world.arrived('80', lineOf({ damagedQty: 0, missingQty: 1 }));

    expect(world.journal).toMatchObject([
      { reason: 'return_restocked', quantity: 2, unitCost: null },
      { reason: 'return_missing', quantity: 1, unitCost: null },
    ]);
    expect(world.out.get('42')).toMatchObject({ outQty: 0, isCounted: false, unitCost: null });
    expect(world.back).toEqual([back('80', { damagedQty: 0, damagedMoved: 0 })]);
  });

  describe('at a location', () => {
    const allGood = lineOf({ damagedQty: 0, missingQty: 0 });

    it('restocks the named one, else the one the parcel left from, else the default', async () => {
      const world = new ReturnWorld();
      const [named, origin] = [await world.locationWorld.added(DEPOT), await world.locationWorld.added(DEPOT)];

      await world.arrived('80', allGood);
      world.origins.set('71', origin);
      await world.arrived('81', allGood);
      await world.arrivedAt(named, '82', allGood);

      expect(world.placed()).toEqual([
        ['shelf', 2, world.main],
        ['shelf', 2, origin],
        ['shelf', 2, named],
      ]);
      expect(world.back.map(({ shelfPlaces }) => shelfPlaces)).toEqual(
        [world.main, origin, named].map((locationId) => [{ locationId, units: 2 }]),
      );
    });

    it('takes the parcel the goods left in for a return that no parcel brought', async () => {
      const world = new ReturnWorld();
      const origin = await world.locationWorld.added(DEPOT);
      world.origins.set('70', origin);

      await world.broughtBack('80', allGood);

      expect(world.placed()).toEqual([['shelf', 2, origin]]);
    });

    it('falls back to the default when the location closed meanwhile, and says so', async () => {
      const world = new ReturnWorld();
      const closed = await world.locationWorld.added(DEPOT);
      world.locationWorld.changeLocation(closed, { isOpen: false });

      await world.arrivedAt(closed, '80', allGood);

      expect(world.journal[0]?.links).toMatchObject({ locationId: world.main, closedLocationId: closed });
    });

    it('gives damaged and missing units no location', async () => {
      const world = new ReturnWorld();

      await world.arrived('80', lineOf());

      expect(world.placed()).toEqual([
        ['shelf', 2, world.main],
        ['damaged', 1, undefined],
        ['carrier', 1, undefined],
      ]);
    });

    it('takes units Vendure had put back from where it put them, and the rest from what is left', async () => {
      const world = new ReturnWorld();
      const depot = await world.locationWorld.added(DEPOT);
      world.locationWorld.onHand.set('42', 9);
      world.locationWorld.unitsAt('42', depot, 1);
      world.moves = [
        left({ units: 3, fulfilmentState: 'Cancelled', shelfCounts: 3, places: [{ locationId: depot, units: 3 }] }),
        left({ units: -3, fulfilmentState: 'Cancelled', shelfCounts: 3, places: [{ locationId: depot, units: -3 }] }),
      ];
      world.out.clear();

      await world.arrived('80', lineOf({ restockQty: 0, damagedQty: 3, missingQty: 0 }));

      expect(world.placed()).toEqual([
        ['shelf', 1, depot],
        ['shelf', 2, world.main],
        ['damaged', 3, undefined],
      ]);
      expect(world.back[0]).toMatchObject({
        shelfMoved: -3,
        shelfPlaces: [
          { locationId: depot, units: -1 },
          { locationId: world.main, units: -2 },
        ],
      });
    });
  });
});
