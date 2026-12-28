import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderStockSync } from '../../application/order-stock-sync.service';
import type { DispatchedParcel, GoodsMove, GoodsOut } from '../../domain/goods-out';
import type { MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { GoodsBack } from '../../domain/ports/return-stock.port';

const scope = { businessId: toBusinessId('7') };
const AT = new Date('2026-12-28T10:00:00Z');
const EVENT = { codOrderId: '900', storeId: '5' };
const left = (change: Partial<GoodsMove> = {}): GoodsMove => ({
  variantId: '42',
  fulfilmentId: '31',
  units: 2,
  isCounted: true,
  unitCost: 900,
  fulfilmentState: 'Shipped',
  soldAt: AT,
  shelfCounts: 0,
  ...change,
});

class OrderWorld {
  moves: GoodsMove[] = [];
  parcel: DispatchedParcel | null = { id: '70', dispatchedAt: AT, fulfilmentId: '31' };
  lostEndId: string | null = null;
  shelfCounts = 0;
  back: GoodsBack[] = [];
  isCounted = true;
  name: string | null = 'Kaftan';
  readonly calls: string[] = [];
  readonly goods = new Map<string, GoodsOut>();
  readonly journal: MovementDraft[] = [];
  private readonly service = new OrderStockSync({
    locks: {
      order: () =>
        this.called('order', { names: new Map([['42', this.name]]), lostEndId: this.lostEndId, place: 'away' }),
      dispatchedParcel: () => this.called('parcel', this.parcel),
      stock: (_scope, ids) => this.called(`stock ${ids.join()}`, new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    goods: {
      movesOf: () => this.called('moves', [...this.moves]),
      outOf: () => Promise.resolve(new Map(this.goods)),
      start: (_scope, _order, variantId, goods) => this.save(variantId, goods),
      change: (_scope, _order, variantId, goods) => this.save(variantId, goods),
    },
    back: { ofOrder: () => Promise.resolve(this.back) },
    items: { countsOf: () => Promise.resolve({ shelf: this.shelfCounts, damaged: 0 }) },
    shelf: { variantOf: () => Promise.resolve({ productId: '1', isCounted: this.isCounted }) },
    movements: {
      record: (_scope, draft) => {
        this.journal.push(draft);
        return Promise.resolve();
      },
    },
    settlement: { settle: (_scope, _order, place) => this.called(`settle ${place}`, undefined) },
  });

  hear = (returned?: readonly string[]) => this.service.sync(scope, EVENT, returned);

  private called<T>(name: string, answer: T): Promise<T> {
    this.calls.push(name);
    return Promise.resolve(answer);
  }

  private save(variantId: string, goods: GoodsOut): Promise<void> {
    this.goods.set(variantId, goods);
    return Promise.resolve();
  }
}

describe('stock following an order', () => {
  it('journals the units that left, with the order, the parcel and the price of the sale', async () => {
    const world = new OrderWorld();
    world.moves = [left()];

    await world.hear();

    expect(world.journal).toEqual([
      {
        item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'SKU-42' },
        bucket: 'shelf',
        direction: 'out',
        quantity: 2,
        reason: 'order_dispatched',
        unitCost: 900,
        links: { codOrderId: '900', parcelId: '70' },
        actorId: null,
      },
    ]);
    expect(world.goods.get('42')).toMatchObject({ outQty: 2, journalledNet: 2, unitCost: 900, parcelId: '70' });
  });

  it('locks the variants of a return with those that were sold, at once, before it writes', async () => {
    const world = new OrderWorld();
    world.moves = [left()];

    await world.hear(['41']);

    expect(world.calls.filter((call) => call.startsWith('stock'))).toEqual(['stock 42,41']);
    expect([...world.goods.keys()]).toEqual(['42']);
    expect(world.journal).toHaveLength(1);
  });

  it('changes nothing when told again', async () => {
    const world = new OrderWorld();
    world.moves = [left()];
    await world.hear();
    const goods = new Map(world.goods);

    await world.hear();

    expect(world.journal).toHaveLength(1);
    expect(world.goods).toEqual(goods);
  });

  it('journals the units that came back at the price they left with, on the parcel that took them', async () => {
    const world = new OrderWorld();
    world.moves = [left()];
    await world.hear();
    world.parcel = null;
    world.moves = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, unitCost: 1_000 })];

    await world.hear();

    expect(world.journal.at(-1)).toMatchObject({
      reason: 'dispatch_cancelled',
      direction: 'in',
      quantity: 2,
      unitCost: 900,
      links: { parcelId: '70' },
    });
  });

  it('keeps nothing of a dispatch the carrier has not answered', async () => {
    const world = new OrderWorld();
    world.moves = [left({ fulfilmentState: 'Pending' })];

    await world.hear();

    expect([world.journal, world.goods.size]).toEqual([[], 0]);
  });

  it('keeps uncounted units that left and journals nothing', async () => {
    const world = new OrderWorld();
    world.moves = [left({ isCounted: false, unitCost: null })];

    await world.hear();

    expect(world.journal).toEqual([]);
    expect(world.goods.get('42')).toMatchObject({ outQty: 2, isCounted: false, unitCost: null });
  });

  it('names a product the store no longer has by its SKU', async () => {
    const world = new OrderWorld();
    world.name = null;
    world.moves = [left()];

    await world.hear();

    expect(world.journal[0]?.item.name).toBe('SKU-42');
  });

  it('locks the order, its parcel, then the stock, and reads what moved again under the locks', async () => {
    const world = new OrderWorld();
    world.moves = [left(), left({ variantId: '9' }), left()];

    await world.hear();

    expect(world.calls).toEqual(['order', 'parcel', 'moves', 'stock 42,9', 'moves', 'settle away']);
  });
});

describe('stock following a lost parcel', () => {
  const told = ({ journal }: OrderWorld) =>
    journal.map(({ reason, bucket, direction, quantity }) => [reason, bucket, direction, quantity]);
  const SENT = ['order_dispatched', 'shelf', 'out', 2];
  const LOST = ['parcel_lost', 'carrier', 'out', 2];
  const FOUND = ['parcel_lost_reversed', 'carrier', 'in', 2];
  const lostWorld = (): OrderWorld => {
    const world = new OrderWorld();
    world.moves = [left()];
    world.lostEndId = '600';
    return world;
  };

  it('tells the loss once, at the price the units left with, also when the dispatch was not heard before', async () => {
    const world = lostWorld();

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([SENT, LOST]);
    expect(world.journal[1]).toMatchObject({ unitCost: 900, links: { codOrderId: '900', parcelId: '70' } });
  });

  it('follows the order, whichever of a loss and its correction is heard last', async () => {
    const world = lostWorld();
    await world.hear();
    world.lostEndId = null;
    await world.hear();
    await world.hear();
    world.lostEndId = '601';
    await world.hear();

    expect(told(world)).toEqual([SENT, LOST, FOUND, LOST]);
  });

  it('tells nothing of a loss that was corrected before anybody heard of it', async () => {
    const world = lostWorld();
    world.lostEndId = null;

    await world.hear();

    expect(told(world)).toEqual([SENT]);
  });

  it.each([
    ['before', false],
    ['after', true],
  ])('takes units off the shelf that Vendure put back %s the loss was heard', async (_case, isHeard) => {
    const world = lostWorld();
    if (isHeard) await world.hear();
    world.moves = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, fulfilmentState: 'Cancelled' })];

    await world.hear();
    await world.hear();

    expect(world.goods.get('42')).toMatchObject({ outQty: 0, journalledLost: 0, journalledLostFromShelf: 2 });
    expect(told(world).at(-1)).toEqual(['parcel_lost', 'shelf', 'out', 2]);
    expect(world.journal.at(-1)?.unitCost).toBe(900);
  });

  const putBackThenLost = async (): Promise<OrderWorld> => {
    const world = lostWorld();
    world.moves = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, fulfilmentState: 'Cancelled' })];
    await world.hear();
    return world;
  };
  const shelfOf = (world: OrderWorld) => told(world).filter(([, bucket]) => bucket === 'shelf');

  it.each([
    ['stops before the loss and starts before its correction', [false, true]],
    ['stops before the loss for good', [false, false]],
    ['stops after the loss', [true, false]],
  ])('pairs a loss at the carrier with its correction when counting %s', async (_case, [atLoss, atCorrection]) => {
    const world = lostWorld();
    world.isCounted = atLoss === true;
    await world.hear();
    world.isCounted = atCorrection === true;
    world.lostEndId = null;

    await world.hear();
    await world.hear();

    expect(told(world)).toEqual([SENT, LOST, FOUND]);
  });

  it('takes nothing off a shelf that is not counted, and gives nothing back to it later', async () => {
    const world = lostWorld();
    world.moves = [left({ fulfilmentState: 'Cancelled' }), left({ units: -2, fulfilmentState: 'Cancelled' })];
    world.isCounted = false;
    await world.hear();
    world.isCounted = true;
    world.shelfCounts = 1;
    world.lostEndId = null;

    await world.hear();

    expect(shelfOf(world)).toEqual([]);
  });

  it('leaves a shelf alone that was counted after the loss took units off it, and notes it once', async () => {
    const world = await putBackThenLost();
    world.shelfCounts = 1;
    await world.hear();
    world.lostEndId = null;

    await world.hear();
    await world.hear();

    expect(shelfOf(world)).toEqual([
      ['parcel_lost', 'shelf', 'out', 2],
      ['parcel_lost_reversed', 'shelf', 'none', 0],
    ]);
    expect(world.journal.at(-1)?.links).toEqual({ codOrderId: '900', parcelId: '70', endId: '600' });
  });
});
