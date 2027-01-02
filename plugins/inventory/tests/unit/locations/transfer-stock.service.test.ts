import { beforeEach, describe, expect, it } from 'vitest';
import { IdempotencyKeyReusedError, NotEnoughOnShelfError, StockItemNotFoundError } from '../../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../../domain/locations/errors';
import { DEPOT } from '../../fakes/location-world';
import { TransferWorld } from '../../fakes/transfer-world';

const VARIANT = '42';

let world: TransferWorld;
let rest: string;
let depot: string;
beforeEach(async () => {
  world = new TransferWorld();
  rest = world.locationWorld.opened();
  depot = await world.locationWorld.added(DEPOT);
  world.counted(VARIANT, 10);
});

describe('a transfer', () => {
  it('moves the units and records both sides of it under one id, the total unchanged', async () => {
    await world.transfer(VARIANT, [rest, depot], 4);

    expect(await world.places(VARIANT)).toEqual({ [rest]: 6, [depot]: 4 });
    expect(world.told()).toEqual([
      ['transfer', 'out', 4, rest],
      ['transfer', 'in', 4, depot],
    ]);
    const [out, back] = world.movements;
    expect(out?.links.transferId).toBeDefined();
    expect(back?.links.transferId).toBe(out?.links.transferId);
    expect(out?.recordedAt).toBeInstanceOf(Date);
    expect(back?.recordedAt).toBe(out?.recordedAt);
    expect(out).toMatchObject({ unitCost: 900, actorId: 1, item: { name: `V${VARIANT}`, sku: `S${VARIANT}` } });
    expect(world.activities).toMatchObject([
      {
        action: 'inventory.stock.transferred',
        moved: { transferId: out?.links.transferId, fromLocationId: rest, toLocationId: depot, quantity: 4 },
      },
    ]);
  });

  it('takes no more than the location holds, the one that holds the rest included', async () => {
    await world.transfer(VARIANT, [rest, depot], 4);
    world.movements.length = 0;

    for (const [from, to, units] of [
      [depot, rest, 5],
      [rest, depot, 7],
    ] as const) {
      await expect(world.transfer(VARIANT, [from, to], units)).rejects.toBeInstanceOf(NotEnoughOnShelfError);
    }

    expect(await world.places(VARIANT)).toEqual({ [rest]: 6, [depot]: 4 });
    expect(world.movements).toEqual([]);
  });

  it('takes nothing out of a short location, and makes it less short from another', async () => {
    await world.transfer(VARIANT, [rest, depot], 4);
    world.locationWorld.onHand.set(VARIANT, 1);

    await expect(world.transfer(VARIANT, [rest, depot], 1)).rejects.toBeInstanceOf(NotEnoughOnShelfError);
    await world.transfer(VARIANT, [depot, rest], 2);

    expect(await world.places(VARIANT)).toEqual({ [rest]: -1, [depot]: 2 });
  });

  it('is made once under one key, which then takes no other body', async () => {
    const request = world.request();

    await world.transfer(VARIANT, [rest, depot], 4, request);
    await world.transfer(VARIANT, [rest, depot], 4, request);

    expect(world.movements).toHaveLength(2);
    await expect(
      world.transfer(VARIANT, [rest, depot], 4, { ...request, body: { quantity: 5 } }),
    ).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
  });

  it('asks whether the variant is counted once it holds its stock', async () => {
    world.stopsWhileLocked.add(VARIANT);

    await expect(world.transfer(VARIANT, [rest, depot], 1)).rejects.toBeInstanceOf(StockItemNotFoundError);

    expect(await world.places(VARIANT)).toEqual({ [rest]: 10 });
  });

  it('finds no variant of another store and locks none', async () => {
    await expect(world.transfer('99', [rest, depot], 1)).rejects.toBeInstanceOf(StockItemNotFoundError);

    expect(world.locked).toEqual([]);
  });

  it('goes to no closed or unknown location, and from no unknown one', async () => {
    const closed = await world.locationWorld.added(DEPOT);
    await world.locationWorld.admin.close(world.caller, closed);

    await expect(world.transfer(VARIANT, [rest, closed], 1)).rejects.toBeInstanceOf(LocationClosedError);
    await expect(world.transfer(VARIANT, [rest, '99'], 1)).rejects.toBeInstanceOf(LocationNotFoundError);
    await expect(world.transfer(VARIANT, ['99', rest], 1)).rejects.toBeInstanceOf(LocationNotFoundError);
  });

  it('finds no unknown destination before it counts what the source holds', async () => {
    await expect(world.transfer(VARIANT, [depot, '99'], 1)).rejects.toBeInstanceOf(LocationNotFoundError);
  });
});

describe('bringing all stock into one location', () => {
  it('empties every other location, each move a transfer of its own', async () => {
    const shop = await world.locationWorld.added(DEPOT);
    await world.transfer(VARIANT, [rest, depot], 4);
    world.movements.length = 0;
    world.activities.length = 0;

    expect(await world.consolidate(shop)).toBe(0);

    expect(await world.places(VARIANT)).toEqual({ [rest]: 0, [shop]: 10 });
    expect(world.told()).toEqual([
      ['transfer', 'out', 6, rest],
      ['transfer', 'in', 6, shop],
      ['transfer', 'out', 4, depot],
      ['transfer', 'in', 4, shop],
    ]);
    expect(new Set(world.movements.map(({ links }) => links.transferId)).size).toBe(2);
    expect(world.activities).toEqual([
      {
        action: 'inventory.stock.consolidated',
        locationId: shop,
        name: 'Depot',
        summary: 'Stock brought together at one location: Depot',
      },
    ]);
  });

  it('moves nothing and says nothing when all is there already', async () => {
    expect(await world.consolidate(rest)).toBe(0);

    expect([world.movements, world.activities, world.locked]).toEqual([[], [], []]);
  });

  it('makes fifty moves at a time, says how many are left, and goes on when run again', async () => {
    const variantIds = Array.from({ length: 101 }, (_each, index) => String(1_000 + index));
    for (const variantId of variantIds) world.counted(variantId, 2);

    const left = [await world.consolidate(depot), await world.consolidate(depot), await world.consolidate(depot)];

    expect(left).toEqual([52, 2, 0]);
    for (const variantId of [...variantIds, VARIANT]) {
      expect((await world.places(variantId))[rest]).toBe(0);
    }
  });

  it('counts moves, not variants, and asks for the locations once', async () => {
    const depots = [depot];
    while (depots.length < 9) depots.push(await world.locationWorld.added(DEPOT));
    const variantIds = ['51', '52', '53', '54', '55', '56'];
    for (const variantId of variantIds) {
      world.counted(variantId, 20);
      for (const from of depots) await world.transfer(variantId, [rest, from], 1);
    }
    world.movements.length = 0;
    world.locationWorld.calls.length = 0;

    expect(await world.consolidate(rest)).toBe(1);

    expect(world.movements).toHaveLength(100);
    expect(world.locationWorld.calls).toEqual(['lock for share']);
    expect(await world.consolidate(rest)).toBe(0);
    expect(world.movements).toHaveLength(108);
    for (const variantId of variantIds) expect(await world.places(variantId)).toEqual({ [rest]: 20 });
  });

  it('takes the units of a deleted product too, by its SKU', async () => {
    await world.transfer(VARIANT, [rest, depot], 4);
    world.deleted.add(VARIANT);
    world.movements.length = 0;

    expect(await world.consolidate(rest)).toBe(0);

    expect(await world.places(VARIANT)).toEqual({ [rest]: 10 });
    expect(world.movements[0]?.item.name).toBe(`S${VARIANT}`);
  });

  it('leaves out a variant whose count stopped meanwhile', async () => {
    world.stopsWhileLocked.add(VARIANT);

    expect(await world.consolidate(depot)).toBe(0);

    expect([world.movements, world.activities]).toEqual([[], []]);
  });

  it('leaves a short location as short as it is', async () => {
    await world.transfer(VARIANT, [rest, depot], 4);
    world.locationWorld.onHand.set(VARIANT, 1);
    const shop = await world.locationWorld.added(DEPOT);

    await world.consolidate(shop);

    expect(await world.places(VARIANT)).toEqual({ [rest]: -3, [shop]: 4 });
  });

  it('goes to no closed or unknown location', async () => {
    await world.locationWorld.admin.close(world.caller, depot);

    await expect(world.consolidate(depot)).rejects.toBeInstanceOf(LocationClosedError);
    await expect(world.consolidate('99')).rejects.toBeInstanceOf(LocationNotFoundError);
  });
});
