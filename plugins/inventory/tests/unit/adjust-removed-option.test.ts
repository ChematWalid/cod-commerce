import { beforeEach, describe, expect, it } from 'vitest';
import { OptionRemovedError } from '../../domain/option-errors';
import { StockWorld } from '../fakes/stock-world';

describe('adjusting the stock of an option that was removed from its product', () => {
  let world: StockWorld;
  let variantId: string;
  let itemId: string;
  beforeEach(async () => {
    world = new StockWorld();
    variantId = world.variant('42');
    await world.add({ variantId, quantity: 5, price: 900 });
    itemId = world.itemOf(variantId).id;
    world.movements.length = 0;
    world.remove(variantId);
  });

  it('takes its units off the shelf, and damaged ones by way of the shelf', async () => {
    await world.adjust(itemId, { delta: -3, reason: 'damaged' });
    await world.adjust(itemId, { delta: 3, reason: 'damaged' });
    await world.adjust(itemId, { delta: -5, reason: 'theft_or_loss' });

    expect([world.shelf.get(variantId)?.onHand, world.itemOf(variantId).damagedQty]).toEqual([0, 0]);
  });

  it.each(['received', 'theft_or_loss', 'promotion_or_gift'] as const)(
    'brings no new one in as "%s"',
    async (reason) => {
      await expect(world.adjust(itemId, { delta: 1, reason })).rejects.toBeInstanceOf(OptionRemovedError);

      expect(world.movements).toEqual([]);
    },
  );

  it.each(['correction', 'stock_count'] as const)('goes from -2 back to 0 with a "%s"', async (reason) => {
    world.shelf.set(variantId, { onHand: -2, allocated: 0, isCounted: true });

    await world.adjust(itemId, { delta: 2, reason });

    expect(world.shelf.get(variantId)?.onHand).toBe(0);
  });

  it('takes no added stock and keeps counting, but takes another buy price', async () => {
    await expect(world.addTo(itemId, { quantity: 1 })).rejects.toBeInstanceOf(OptionRemovedError);
    await expect(world.stop(itemId)).rejects.toBeInstanceOf(OptionRemovedError);

    await world.edit(itemId, 1000);

    expect([world.shelf.get(variantId)?.onHand, world.itemOf(variantId).unitCost]).toEqual([5, 1000]);
  });
});
