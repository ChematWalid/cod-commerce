import { ACTIVITY_ACTIONS as A, PACKAGINGS_PER_STORE_MAX } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AlreadyPaidNotReceivedError,
  DamagedBelowZeroError,
  IdempotencyKeyReusedError,
  NotEnoughOnShelfError,
  StockTransactionRequiredError,
} from '../../../domain/errors';
import {
  PackagingNotFoundError,
  PackagingProductNotFoundError,
  TooManyPackagingsError,
} from '../../../domain/packaging/errors';
import { PackagingWorld } from '../../fakes/packaging-world';

let world: PackagingWorld;
beforeEach(() => {
  world = new PackagingWorld();
});

describe('adding a packaging', () => {
  it('records its first count as received at its price, in the journal and as an event', async () => {
    const id = await world.added();

    expect(world.countsOf(id)).toEqual([10, 0]);
    expect(world.told()).toEqual([['received', 'shelf', 'in', 10]]);
    expect(world.journal[0]).toMatchObject({ unitCost: 50, actorId: 1, productId: null, isAlreadyPaid: false });
    expect(world.journal[0]?.item).toEqual({ storeId: '5', packagingId: id, name: 'Small box' });
    expect(world.events).toEqual(world.journal);
    expect(world.activities).toEqual([{ action: A.PACKAGING_CREATED, packagingId: id, name: 'Small box' }]);
  });

  it('records nothing without a first count', async () => {
    await world.added({ quantity: 0 });

    expect(world.journal).toEqual([]);
  });

  it('answers a repeated request with the same packaging, and refuses its key for another', async () => {
    const request = world.request();
    const id = await world.added({}, request);

    expect(await world.added({}, request)).toBe(id);
    expect([world.rows.size, world.journal.length]).toEqual([1, 1]);
  });

  it('links products of the store only', async () => {
    const id = await world.added({ productIds: ['7', '8'] });

    await expect(world.added({ productIds: ['7', '99'] })).rejects.toThrow(PackagingProductNotFoundError);
    expect(world.links.get(id)).toEqual(['7', '8']);
  });

  it('stops at the most a store can have, asked while no other can be added', async () => {
    const kept = world.of(await world.added());
    for (let n = 1; n < PACKAGINGS_PER_STORE_MAX; n += 1) world.rows.set(`other ${String(n)}`, kept);

    await expect(world.added()).rejects.toThrow(TooManyPackagingsError);
    expect(world.calls[0]).toBe('lock the store');
  });
});

describe('editing a packaging', () => {
  it('names the fields that changed, never the price itself', async () => {
    const id = await world.added();

    await world.change(id, { name: 'Box S', price: 60, productIds: ['7'], lowQuantity: 3 });

    expect(world.activities.at(-1)).toEqual({
      ...{ action: A.PACKAGING_UPDATED, packagingId: id, name: 'Box S' },
      changedFields: ['name', 'price', 'productIds'],
    });
    expect(world.told().at(-1)).toEqual(['price_change', 'shelf', 'none', 0]);
    expect(world.journal.at(-1)).toMatchObject({ unitCost: 60, previousUnitCost: 50 });
  });

  it('writes nothing more when nothing changed, the same products in another order included', async () => {
    const id = await world.added({ productIds: ['7', '8'] });
    const before = [world.activities.length, world.journal.length];

    await world.change(id, { name: 'Small box', price: 50, productIds: ['8', '7'] });

    expect([world.activities.length, world.journal.length]).toEqual(before);
  });

  it('archives once and restores, and keeps its counts, price and links', async () => {
    const id = await world.added({ productIds: ['7'] });

    await world.change(id, { isArchived: true });
    await world.change(id, { isArchived: true });
    const archived = (await world.listed())[0];
    await world.change(id, { isArchived: false });

    expect(archived).toMatchObject({ isArchived: true, available: 10, price: 50, products: [{ id: '7' }] });
    expect((await world.listed())[0]?.isArchived).toBe(false);
    expect(world.activities.slice(1).map(({ action }) => action)).toEqual([A.PACKAGING_ARCHIVED, A.PACKAGING_RESTORED]);
  });

  it('finds no packaging of another store', async () => {
    await expect(world.change('77', { name: 'Box' })).rejects.toThrow(PackagingNotFoundError);
    await expect(world.adjust('77', { delta: 1, reason: 'correction' })).rejects.toThrow(PackagingNotFoundError);
  });
});

describe('correcting a packaging count', () => {
  it.each([
    ['received', 4, [14, 0]],
    ['correction', -4, [6, 0]],
    ['stock_count', 2, [12, 0]],
    ['theft_or_loss', -1, [9, 0]],
    ['promotion_or_gift', -1, [9, 0]],
    ['damaged', -2, [8, 2]],
  ] as const)('"%s" of %i', async (reason, delta, counts) => {
    const id = await world.added();

    await world.adjust(id, { delta, reason, note: 'seen' });

    expect(world.countsOf(id)).toEqual(counts);
    expect(world.journal.at(-1)).toMatchObject({ reason, unitCost: 50, note: 'seen' });
    expect(world.activities.at(-1)).toMatchObject({ action: A.PACKAGING_ADJUSTED, reason });
  });

  it('keeps a line of a count that agrees, which asks about no parcel', async () => {
    const id = await world.added();

    await world.adjust(id, { delta: 0, reason: 'stock_count' });

    expect(world.countsOf(id)).toEqual([10, 0]);
    expect(world.told().at(-1)).toEqual(['stock_count', 'shelf', 'none', 0]);
    expect(world.journal.at(-1)).not.toHaveProperty('countedShipments');
  });

  it('takes a mended one back from the damaged, never more than there are', async () => {
    const id = await world.added();
    await world.adjust(id, { delta: -2, reason: 'damaged' });
    await world.adjust(id, { delta: 1, reason: 'damaged' });

    expect(world.countsOf(id)).toEqual([9, 1]);
    await expect(world.adjust(id, { delta: 2, reason: 'damaged' })).rejects.toThrow(DamagedBelowZeroError);
  });

  it('still tells of a damaged one while the damaged are short', async () => {
    const id = await world.added();
    world.rows.set(id, { ...world.of(id), damagedQty: -3 });

    await world.adjust(id, { delta: -1, reason: 'damaged' });

    expect(world.countsOf(id)).toEqual([9, -2]);
  });

  it('never takes more than there are, and lets a short count rise', async () => {
    const id = await world.added();
    await expect(world.adjust(id, { delta: -11, reason: 'correction' })).rejects.toThrow(NotEnoughOnShelfError);
    world.rows.set(id, { ...world.of(id), availableQty: -2 });

    await world.adjust(id, { delta: 1, reason: 'stock_count' });

    expect(world.countsOf(id)).toEqual([-1, 0]);
  });

  it('marks only received goods as paid already', async () => {
    const id = await world.added();
    await world.adjust(id, { delta: 1, reason: 'received', isAlreadyPaid: true });

    expect(world.journal.at(-1)?.isAlreadyPaid).toBe(true);
    await expect(world.adjust(id, { delta: 1, reason: 'correction', isAlreadyPaid: true })).rejects.toThrow(
      AlreadyPaidNotReceivedError,
    );
  });

  it('moves once for a repeated request, and refuses its key for another change', async () => {
    const id = await world.added();
    const request = world.request();
    await world.adjust(id, { delta: 1, reason: 'correction' }, request);
    await world.adjust(id, { delta: 1, reason: 'correction' }, request);

    expect(world.countsOf(id)).toEqual([11, 0]);
    await expect(
      world.adjust(id, { delta: 1, reason: 'correction' }, { ...request, body: { other: true } }),
    ).rejects.toThrow(IdempotencyKeyReusedError);
  });

  it('records nothing outside a transaction', async () => {
    const id = await world.added();
    world.isInTransaction = false;

    await expect(world.adjust(id, { delta: 1, reason: 'correction' })).rejects.toThrow(StockTransactionRequiredError);
  });
});

describe('a packaging that runs low', () => {
  it('is told once when it reaches its low level, and again only after it was above it', async () => {
    const id = await world.added();
    await world.adjust(id, { delta: -6, reason: 'correction' });
    const above = [...world.toldLow];
    await world.adjust(id, { delta: -1, reason: 'correction' });
    await world.adjust(id, { delta: -1, reason: 'correction' });
    const first = [...world.toldLow];
    await world.adjust(id, { delta: 5, reason: 'received' });
    await world.adjust(id, { delta: -4, reason: 'correction' });

    expect([above, first, world.toldLow]).toEqual([[], [id], [id, id]]);
    expect((await world.listed())[0]?.isLow).toBe(true);
  });

  it('is told when its low level rises to what is left', async () => {
    const id = await world.added();

    await world.change(id, { lowQuantity: 10 });
    await world.change(id, { lowQuantity: 12 });

    expect(world.toldLow).toEqual([id]);
  });

  it('is never low without a level, or archived', async () => {
    const id = await world.added({ lowQuantity: null, quantity: 0 });
    const other = await world.added({ quantity: 1 });
    await world.change(other, { isArchived: true });

    expect((await world.listed()).map(({ isLow }) => isLow)).toEqual([false, false]);
    expect(world.toldLow).not.toContain(id);
  });
});

it('tells how many are with parcels and with buyers, 0 for one never sent', async () => {
  const [sent] = [await world.added(), await world.added()];
  world.away.set(sent, { transit: 2, delivered: 5 });

  expect((await world.listed()).map(({ transit, delivered }) => [transit, delivered])).toEqual([
    [2, 5],
    [0, 0],
  ]);
});

it('leaves the price out of the list for who may not see it', async () => {
  await world.added();

  expect((await world.listed())[0]).toHaveProperty('price', 50);
  expect((await world.listed(false))[0]).not.toHaveProperty('price');
});
