import { ACTIVITY_ACTIONS as A, STOCK_TOTAL_MAX, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AlreadyPaidNotReceivedError,
  NotEnoughOnShelfError,
  StockItemNotFoundError,
  StockTotalTooLargeError,
} from '../../domain/errors';
import { LocationClosedError, LocationNotFoundError } from '../../domain/locations/errors';
import { OptionRemovedError } from '../../domain/option-errors';
import { damagedAfter } from '../../domain/movement';
import { StockWorld } from '../fakes/stock-world';

describe('adjusting stock', () => {
  let world: StockWorld;
  let variantId: string;
  let itemId: string;
  beforeEach(async () => {
    world = new StockWorld();
    variantId = world.variant('42');
    await world.add({ variantId, quantity: 5, price: 900 });
    itemId = world.itemOf(variantId).id;
    world.movements.length = 0;
    world.activities.length = 0;
  });

  it.each(['correction', 'stock_count', 'theft_or_loss', 'promotion_or_gift'] as const)(
    'moves the shelf up and down with "%s"',
    async (reason) => {
      await world.adjust(itemId, { delta: 2, reason, note: 'counted twice' });
      await world.adjust(itemId, { delta: -3, reason });

      expect(world.told()).toEqual([
        [reason, 'shelf', 'in', 2],
        [reason, 'shelf', 'out', 3],
      ]);
      expect(world.movements[0]).toMatchObject({ note: 'counted twice', unitCost: 900 });
      expect(world.shelf.get(variantId)?.onHand).toBe(4);
    },
  );

  it.each(['correction', 'stock_count'] as const)(
    'takes a "%s" that agrees with the shelf as a count, with a line that moves no units',
    async (reason) => {
      await world.adjust(itemId, { delta: 0, reason });

      expect([world.told(), world.counted]).toEqual([[[reason, 'shelf', 'none', 0]], ['42 at 5']]);
      expect(world.activities).toEqual([expect.objectContaining({ action: A.STOCK_ADJUSTED, reason })]);
    },
  );

  it('counts the shelf again after a stop, which had counted damaged as empty', async () => {
    await world.stop(itemId);
    await world.add({ variantId, quantity: 0 });

    expect(world.counted).toEqual(['42 damaged', '42 every-location']);
  });

  it('moves damaged units from the shelf to damaged, and back', async () => {
    await world.adjust(itemId, { delta: -3, reason: 'damaged' });
    await world.adjust(itemId, { delta: 1, reason: 'damaged' });

    expect(world.told()).toEqual([
      ['damaged', 'shelf', 'out', 3],
      ['damaged', 'damaged', 'in', 3],
      ['damaged', 'shelf', 'in', 1],
      ['damaged', 'damaged', 'out', 1],
    ]);
    expect([world.shelf.get(variantId)?.onHand, world.itemOf(variantId).damagedQty]).toEqual([3, 2]);
  });

  describe('of an option that was removed from its product', () => {
    beforeEach(() => {
      world.remove(variantId);
    });

    it('takes its units off the shelf, and damaged ones by way of the shelf', async () => {
      await world.adjust(itemId, { delta: -3, reason: 'damaged' });
      await world.adjust(itemId, { delta: 3, reason: 'damaged' });
      await world.adjust(itemId, { delta: -5, reason: 'theft_or_loss' });

      expect([world.shelf.get(variantId)?.onHand, world.itemOf(variantId).damagedQty]).toEqual([0, 0]);
    });

    it.each(['received', 'correction', 'stock_count', 'theft_or_loss', 'promotion_or_gift'] as const)(
      'brings none in as "%s"',
      async (reason) => {
        await expect(world.adjust(itemId, { delta: 1, reason })).rejects.toBeInstanceOf(OptionRemovedError);

        expect(world.movements).toEqual([]);
      },
    );

    it('takes no added stock and keeps counting, but takes another buy price', async () => {
      await expect(world.addTo(itemId, { quantity: 1 })).rejects.toBeInstanceOf(OptionRemovedError);
      await expect(world.stop(itemId)).rejects.toBeInstanceOf(OptionRemovedError);

      await world.edit(itemId, 1000);

      expect([world.shelf.get(variantId)?.onHand, world.itemOf(variantId).unitCost]).toEqual([5, 1000]);
    });
  });

  it('takes no more than the shelf holds, but adds to a shelf below zero', async () => {
    await expect(world.adjust(itemId, { delta: -6, reason: 'correction' })).rejects.toBeInstanceOf(
      NotEnoughOnShelfError,
    );
    expect(world.movements).toEqual([]);

    world.shelf.set(variantId, { onHand: -4, allocated: 0, isCounted: true });
    await world.adjust(itemId, { delta: 1, reason: 'correction' });
    expect(world.shelf.get(variantId)?.onHand).toBe(-3);
  });

  it('refuses a shelf or a damaged total the database cannot hold', async () => {
    world.shelf.set(variantId, { onHand: STOCK_TOTAL_MAX, allocated: 0, isCounted: true });

    await expect(world.adjust(itemId, { delta: 1, reason: 'correction' })).rejects.toBeInstanceOf(
      StockTotalTooLargeError,
    );
    expect(() => damagedAfter(STOCK_TOTAL_MAX, 1)).toThrow(StockTotalTooLargeError);
  });

  it('counts again from 0 after a stop with a movement of no units', async () => {
    await world.stop(itemId);

    await world.add({ variantId, quantity: 0 });

    expect(world.told()).toEqual([['stock_count', 'shelf', 'none', 0]]);
  });

  describe('at a location', () => {
    const at = (locationId: string) => ({ locationId: toSnowflake(locationId) });

    it.each(['correction', 'stock_count'] as const)('counts the one a "%s" names, and no other', async (reason) => {
      const depot = world.depot();

      await world.adjust(itemId, { delta: 2, reason, ...at(depot) });
      await world.adjust(itemId, { delta: 0, reason, ...at(depot) });
      await world.adjust(itemId, { delta: -1, reason });

      expect(world.counted).toEqual(['42 at 8', '42 at 8', '42 at 5']);
    });

    it('remembers where damaged units were mended', async () => {
      const depot = world.depot();
      await world.adjust(itemId, { delta: -2, reason: 'damaged' });

      await world.adjust(itemId, { delta: 2, reason: 'damaged', ...at(depot) });

      expect(world.mended).toEqual([['42', depot, 2]]);
    });

    it('changes the named one, else the default', async () => {
      const depot = world.depot();

      await world.adjust(itemId, { delta: 4, reason: 'correction', ...at(depot) });
      await world.adjust(itemId, { delta: -1, reason: 'correction' });

      expect(await world.placesOf(variantId)).toEqual({ 5: 4, [depot]: 4 });
      expect(world.toldPlaces()).toEqual([
        ['shelf', 'in', 4, depot],
        ['shelf', 'out', 1, '5'],
      ]);
    });

    it('follows the default flag, not the first location', async () => {
      const depot = world.depot('8', { isDefault: true });
      world.rows.changeLocation('5', { isDefault: false });

      await world.adjust(itemId, { delta: 2, reason: 'correction' });

      expect(await world.placesOf(variantId)).toEqual({ 5: 5, [depot]: 2 });
    });

    it('takes damaged units from it, and keeps none of them there', async () => {
      const depot = world.depot();
      await world.adjust(itemId, { delta: 4, reason: 'correction', ...at(depot) });
      world.movements.length = 0;

      await world.adjust(itemId, { delta: -3, reason: 'damaged', ...at(depot) });

      expect(await world.placesOf(variantId)).toEqual({ 5: 5, [depot]: 1 });
      expect(world.toldPlaces()).toEqual([
        ['shelf', 'out', 3, depot],
        ['damaged', 'in', 3, undefined],
      ]);
    });

    it('never takes one below 0, however much the others hold', async () => {
      const depot = world.depot();
      await world.adjust(itemId, { delta: 2, reason: 'correction', ...at(depot) });
      world.movements.length = 0;

      await expect(world.adjust(itemId, { delta: -3, reason: 'correction', ...at(depot) })).rejects.toBeInstanceOf(
        NotEnoughOnShelfError,
      );
      await expect(world.adjust(itemId, { delta: -6, reason: 'correction' })).rejects.toBeInstanceOf(
        NotEnoughOnShelfError,
      );

      expect([world.movements, await world.placesOf(variantId)]).toEqual([[], { 5: 5, [depot]: 2 }]);
    });

    it('refuses a closed one and one the store does not have', async () => {
      const closed = world.depot('8', { isOpen: false });

      await expect(world.adjust(itemId, { delta: 1, reason: 'correction', ...at(closed) })).rejects.toBeInstanceOf(
        LocationClosedError,
      );
      await expect(world.adjust(itemId, { delta: 1, reason: 'correction', ...at('9') })).rejects.toBeInstanceOf(
        LocationNotFoundError,
      );
      expect(world.movements).toEqual([]);
    });

    it('adds received units, and a first count, to the named one', async () => {
      const [depot, fresh] = [world.depot(), world.variant('43')];

      await world.addAt(depot, { variantId, quantity: 3 }, { variantId: fresh, quantity: 6 });
      await world.addTo(itemId, { quantity: 2, ...at(depot) });
      await world.addTo(itemId, { quantity: 1 });

      expect(await world.placesOf(variantId)).toEqual({ 5: 6, [depot]: 5 });
      expect(await world.placesOf(fresh)).toEqual({ 5: 0, [depot]: 6 });
    });

    it('keeps both the location and that the goods were already paid for', async () => {
      const depot = world.depot();

      await world.adjust(itemId, { delta: 2, reason: 'received', isAlreadyPaid: true, ...at(depot) });

      expect(await world.placesOf(variantId)).toEqual({ 5: 5, [depot]: 2 });
      expect(world.movements).toMatchObject([{ isAlreadyPaid: true, links: { locationId: depot } }]);
    });
  });

  it('keeps that received goods were already paid for, and refuses it for any other reason', async () => {
    await world.adjust(itemId, { delta: 1, reason: 'received', isAlreadyPaid: true });
    await world.adjust(itemId, { delta: 1, reason: 'received' });
    const refused = world.adjust(itemId, { delta: 1, reason: 'correction', isAlreadyPaid: true });

    await expect(refused).rejects.toBeInstanceOf(AlreadyPaidNotReceivedError);
    expect(world.movements.map(({ isAlreadyPaid }) => isAlreadyPaid)).toEqual([true, false]);
  });

  it('names the reason in the activity entry', async () => {
    await world.adjust(itemId, { delta: -1, reason: 'theft_or_loss' });

    expect(world.activities).toEqual([expect.objectContaining({ action: A.STOCK_ADJUSTED, reason: 'theft_or_loss' })]);
  });

  it('stops counting with an activity entry and no movement, and starts again from a new count', async () => {
    await world.adjust(itemId, { delta: -2, reason: 'damaged' });
    world.movements.length = 0;

    await world.stop(itemId);

    expect(world.movements).toEqual([]);
    expect(world.activities.at(-1)?.action).toBe(A.STOCK_COUNTING_STOPPED);
    await expect(world.adjust(itemId, { delta: 1, reason: 'correction' })).rejects.toBeInstanceOf(
      StockItemNotFoundError,
    );

    await world.add({ variantId, quantity: 9 });
    expect(world.itemOf(variantId)).toMatchObject({ id: itemId, damagedQty: 0, unitCost: 900 });
    expect(world.shelf.get(variantId)?.onHand).toBe(9);
    expect(world.told()).toEqual([['stock_count', 'shelf', 'in', 9]]);
    expect(world.movements[0]?.note).toBeNull();
    expect(world.activities.at(-1)).toMatchObject({ action: A.STOCK_ADJUSTED, reason: 'stock_count' });
  });

  it('forgets where the units of a stopped product were, under its stock lock, and of no other', async () => {
    const [depot, other] = [world.depot(), world.variant('43')];
    world.rows.setUnits(variantId, depot, 10);
    world.rows.setUnits(other, depot, 4);
    world.calls.length = 0;
    world.rows.calls.length = 0;

    await world.stop(itemId);

    expect(await world.placesOf(variantId)).toEqual({ 5: 5 });
    expect(await world.placesOf(other)).toMatchObject({ [depot]: 4 });
    expect([world.calls, world.rows.calls]).toEqual([[`stock ${variantId}`], [`forget places of ${variantId}`]]);
  });

  it('tells the storefront of a stop, which no movement does', async () => {
    world.changedProducts.length = 0;

    await world.stop(itemId);

    expect(world.changedProducts).toEqual([`1${variantId}`]);
  });

  it('finds no item under an unknown id', async () => {
    await expect(world.stop('1')).rejects.toBeInstanceOf(StockItemNotFoundError);
  });
});
