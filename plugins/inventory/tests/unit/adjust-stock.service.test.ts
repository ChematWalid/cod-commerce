import { ACTIVITY_ACTIONS as A, STOCK_TOTAL_MAX } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AlreadyPaidNotReceivedError,
  NotEnoughOnShelfError,
  StockItemNotFoundError,
  StockTotalTooLargeError,
} from '../../domain/errors';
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
    'takes a "%s" that agrees with the shelf as a count, without a movement',
    async (reason) => {
      await world.adjust(itemId, { delta: 0, reason });

      expect([world.movements, world.counted]).toEqual([[], ['42 shelf']]);
      expect(world.activities).toEqual([expect.objectContaining({ action: A.STOCK_ADJUSTED, reason })]);
    },
  );

  it('counts the shelf again after a stop, which had counted damaged as empty', async () => {
    await world.stop(itemId);
    await world.add({ variantId, quantity: 0 });

    expect(world.counted).toEqual(['42 damaged', '42 shelf']);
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

  it('tells the storefront of a stop, which no movement does', async () => {
    world.changedProducts.length = 0;

    await world.stop(itemId);

    expect(world.changedProducts).toEqual([`1${variantId}`]);
  });

  it('finds no item under an unknown id', async () => {
    await expect(world.stop('1')).rejects.toBeInstanceOf(StockItemNotFoundError);
  });
});
