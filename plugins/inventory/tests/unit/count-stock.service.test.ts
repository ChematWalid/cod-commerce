import { ACTIVITY_ACTIONS as A, DomainError, FEATURE_KEYS, registerFeatureGate } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PackNotCountedError, StockItemNotFoundError } from '../../domain/errors';
import { CALLER, StockWorld } from '../fakes/stock-world';

class PlanRefusal extends DomainError {
  readonly code = 'plan.limit';
}

const asked: string[] = [];
let isPlanFull = false;
registerFeatureGate({
  assertEnabled: (feature) => {
    asked.push(feature);
    return isPlanFull ? Promise.reject(new PlanRefusal('full')) : Promise.resolve();
  },
});

describe('adding stock', () => {
  let world: StockWorld;
  beforeEach(() => {
    world = new StockWorld();
    asked.length = 0;
    isPlanFull = false;
  });

  it('starts counting with one received movement and what open orders hold', async () => {
    const variantId = world.variant('42');
    world.heldByOrders.set(variantId, 2);

    await world.add({ variantId, quantity: 5, price: 900, lowQuantity: 1 });

    expect(world.shelf.get(variantId)).toEqual({ onHand: 5, allocated: 2, isCounted: true });
    expect(world.itemOf(variantId)).toMatchObject({ unitCost: 900, lowQuantity: 1 });
    expect(world.movements).toEqual([
      expect.objectContaining({
        reason: 'received',
        quantity: 5,
        unitCost: 900,
        previousUnitCost: null,
        note: null,
        actorId: 1,
      }),
    ]);
  });

  it('keeps one choice for every variant of a request, only where a price would be booked', async () => {
    const [priced, unpriced] = [world.variant('42'), world.variant('43')];

    await world.addPaid({ variantId: priced, quantity: 5, price: 900 }, { variantId: unpriced, quantity: 5 });
    await world.add({ variantId: priced, quantity: 1 });
    await world.stop(world.itemOf(priced).id);
    await world.addPaid({ variantId: priced, quantity: 4 });

    expect(world.movements.map(({ reason, isAlreadyPaid }) => [reason, isAlreadyPaid])).toEqual([
      ['received', true],
      ['received', false],
      ['received', false],
      ['stock_count', false],
    ]);
  });

  it('tells the storefront of a start, whatever is left', async () => {
    const variantId = world.variant('42');
    world.heldByOrders.set(variantId, 9);

    await world.add({ variantId, quantity: 5 });

    expect(world.changedProducts).toEqual(['142']);
  });

  it('starts counting at 0', async () => {
    await world.add({ variantId: world.variant('42'), quantity: 0 });

    expect(world.told()).toEqual([['received', 'shelf', 'none', 0]]);
  });

  it('counts the new options of a product from 0, without a price', async () => {
    const [medium, large] = [world.variant('42', '9'), world.variant('43', '9')];

    await world.counting.countNew(CALLER, [medium, large]);

    expect([medium, large].map((id) => [world.shelf.get(id)?.onHand, world.itemOf(id).unitCost])).toEqual([
      [0, null],
      [0, null],
    ]);
    expect(world.told()).toEqual([
      ['received', 'shelf', 'none', 0],
      ['received', 'shelf', 'none', 0],
    ]);
    expect(asked).toEqual([FEATURE_KEYS.TrackedItems]);
  });

  it('claims the key, locks every product by id, then the stock', async () => {
    const [first, second] = [world.variant('42', '30'), world.variant('41', '9')];

    await world.add({ variantId: first, quantity: 1 }, { variantId: second, quantity: 1 });

    expect(world.calls).toEqual(['key key 0', 'product 9', 'product 30', 'stock 42,41']);
  });

  it('asks the plan once when counting starts, and not when all are counted', async () => {
    const [one, two] = [world.variant('42'), world.variant('43')];

    await world.add({ variantId: one, quantity: 1 }, { variantId: two, quantity: 1 });
    await world.add({ variantId: one, quantity: 1 });

    expect(asked).toEqual(['tracked-items']);
  });

  it('writes nothing when the plan refuses', async () => {
    isPlanFull = true;

    await expect(world.add({ variantId: world.variant('42'), quantity: 1 })).rejects.toBeInstanceOf(PlanRefusal);

    expect([world.items.size, world.movements]).toEqual([0, []]);
  });

  it('refuses a pack, names its products once, and never asks the plan', async () => {
    const rows = [world.pack('50', ['3', '4']), world.pack('51', ['4', '5']), world.variant('42')];

    const refusal: unknown = await world
      .add(...rows.map((variantId) => ({ variantId, quantity: 1 })))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(PackNotCountedError);
    expect((refusal as PackNotCountedError).products.map(({ productId }) => productId)).toEqual(['3', '4', '5']);
    expect([asked, world.movements]).toEqual([[], []]);
  });

  it('refuses the whole batch for one variant the store does not have', async () => {
    const adding = world.add({ variantId: world.variant('42'), quantity: 1 }, { variantId: '999', quantity: 1 });

    await expect(adding).rejects.toBeInstanceOf(StockItemNotFoundError);

    expect([world.items.size, world.movements]).toEqual([0, []]);
  });

  it('receives more at a new price: the new price stays, the movement keeps both', async () => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 5, price: 900 });

    await world.addTo(world.itemOf(variantId).id, { quantity: 3, price: 1000 });

    expect(world.shelf.get(variantId)?.onHand).toBe(8);
    expect(world.itemOf(variantId).unitCost).toBe(1000);
    expect(world.movements.at(-1)).toMatchObject({ quantity: 3, unitCost: 1000, previousUnitCost: 900, note: null });
  });

  it('keeps the price when none is given', async () => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 5, price: 900 });

    await world.add({ variantId, quantity: 3 });

    expect(world.movements.at(-1)).toMatchObject({ unitCost: 900, previousUnitCost: null });
  });

  it.each([
    ['a new price is a price change of no units', { price: 700 }, [['price_change', 'shelf', 'none', 0]]],
    ['the same price is no change', { price: 900 }, []],
    ['a low level is no movement', { lowQuantity: 4 }, []],
  ])('edits an item: %s', async (_case, change, expected) => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 5, price: 900 });
    world.movements.length = 0;

    await world.addTo(world.itemOf(variantId).id, { ...change, quantity: 0 });

    expect(world.told()).toEqual(expected);
  });

  it('writes who did what, without an amount', async () => {
    const variantId = world.variant('42');

    await world.add({ variantId, quantity: 12345, price: 67890, lowQuantity: 24680 });

    expect(world.activities.map(({ action }) => action)).toEqual([
      A.BUY_PRICE_CHANGED,
      A.LOW_STOCK_CHANGED,
      A.STOCK_ADDED,
    ]);
    expect(JSON.stringify(world.activities)).not.toMatch(/12345|67890|24680/);
  });

  it('shows levels and price only to a caller who may see each', async () => {
    const variantId = world.variant('42');
    world.heldByOrders.set(variantId, 7);
    await world.add({ variantId, quantity: 5, price: 900 });
    const seen = (levels: boolean, prices: boolean) => world.views.of(CALLER, [variantId], { levels, prices });

    const ids = { id: world.itemOf(variantId).id, variantId };
    const counts = { onHand: 5, allocated: 7, sellable: -2, damaged: 0, lowQuantity: null };
    expect(await seen(false, false)).toEqual([ids]);
    expect(await seen(true, false)).toEqual([{ ...ids, ...counts }]);
    expect(await seen(false, true)).toEqual([{ ...ids, price: 900 }]);
  });
});
