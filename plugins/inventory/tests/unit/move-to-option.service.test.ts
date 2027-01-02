import { type Snowflake, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotEnoughOnShelfError, StockItemNotFoundError } from '../../domain/errors';
import { OptionNotCountedError, OptionRemovedError } from '../../domain/option-errors';
import { MAIN_LOCATION } from '../fakes/location-rows';
import { OptionWorld } from '../fakes/option-world';

const PRODUCT = '9';

describe('moving units to another option', () => {
  let world: OptionWorld;
  const [small, medium, large] = ['42', '43', '44'] as [Snowflake, Snowflake, Snowflake];

  beforeEach(() => {
    world = new OptionWorld();
    for (const id of [small, medium, large]) world.variant(id, PRODUCT);
  });

  const counted = async (variantId: string, quantity: number, price?: number): Promise<string> => {
    await world.add({ variantId, quantity, ...(price === undefined ? {} : { price }) });
    return world.itemOf(variantId).id;
  };
  const goodsOf = (variantId: string) => {
    const { unitCost, damagedQty } = world.itemOf(variantId);
    return [world.shelf.get(variantId)?.onHand, damagedQty, unitCost];
  };
  const valueOf = (...variantIds: string[]) =>
    variantIds
      .map(goodsOf)
      .reduce((total, [onHand = 0, damaged, price]) => total + (Number(onHand) + Number(damaged)) * Number(price), 0);

  it('shares 40 at 900 as 10, 15 and 15, worth 36,000 as before, in 2 linked pairs', async () => {
    const shirt = await counted(small, 40, 900);
    await counted(medium, 0);
    await counted(large, 0);
    world.movements.length = 0;

    await world.moveToOption(shirt, { toVariantId: medium, quantity: 15 });
    await world.moveToOption(shirt, { toVariantId: large, quantity: 15 });

    expect([small, medium, large].map(goodsOf)).toEqual([
      [10, 0, 900],
      [15, 0, 900],
      [15, 0, 900],
    ]);
    expect(valueOf(small, medium, large)).toBe(36_000);
    expect(world.told()).toEqual([
      ['moved_to_option', 'shelf', 'out', 15],
      ['moved_to_option', 'shelf', 'in', 15],
      ['moved_to_option', 'shelf', 'out', 15],
      ['moved_to_option', 'shelf', 'in', 15],
    ]);
    const [first, second, third, fourth] = world.movements.map(({ links }) => links.transferId);
    expect([first, third]).toEqual([second, fourth]);
    expect(first).not.toBe(third);
    expect(world.counted).toEqual([]);
  });

  it('keeps damaged units damaged: 38 and 2 stay 38 and 2', async () => {
    const shirt = await counted(small, 40, 900);
    await world.adjust(shirt, { delta: -2, reason: 'damaged' });
    await counted(medium, 0);

    await world.moveToOption(shirt, { toVariantId: medium, quantity: 38, damaged: 2 });

    expect([small, medium].map(goodsOf)).toEqual([
      [0, 0, 900],
      [38, 2, 900],
    ]);
  });

  it('adds to an option with the same price: 40 and 10 at 900 are 50, worth 45,000', async () => {
    const shirt = await counted(small, 40, 900);
    await counted(medium, 10, 900);

    await world.moveToOption(shirt, { toVariantId: medium, quantity: 40 });

    expect(goodsOf(medium)).toEqual([50, 0, 900]);
    expect(valueOf(small, medium)).toBe(45_000);
  });

  it.each([
    ['another price', 1_000, 'inventory.option-prices-differ'],
    ['no price', undefined, 'inventory.option-price-missing'],
  ])('is refused to an option with goods at %s, which both stay as they are', async (_case, price, code) => {
    const shirt = await counted(small, 40, 900);
    await counted(medium, 10, price);
    world.movements.length = 0;
    const toMedium = { toVariantId: medium, quantity: 40 };

    await expect(world.moveToOption(shirt, toMedium)).rejects.toMatchObject({
      code,
      prices: { from: 900, to: price ?? null },
    });
    await expect(world.moveToOption(shirt, toMedium, { seesPrices: false })).rejects.toMatchObject({
      code,
      prices: undefined,
    });

    expect([goodsOf(small), goodsOf(medium)]).toEqual([
      [40, 0, 900],
      [10, 0, price ?? null],
    ]);
    expect(world.movements).toEqual([]);
  });

  it('gives an option without goods the price of the units that come, and tells the one it had', async () => {
    const shirt = await counted(small, 40, 900);
    const other = await counted(medium, 1, 1_000);
    await world.adjust(other, { delta: -1, reason: 'theft_or_loss' });

    await world.moveToOption(shirt, { toVariantId: medium, quantity: 40 });

    expect(goodsOf(medium)).toEqual([40, 0, 900]);
    expect(world.movements.slice(-2).map(({ previousUnitCost }) => previousUnitCost)).toEqual([undefined, 1_000]);
  });

  it('stays at its location, and takes no more than stands there', async () => {
    const depot = world.depot();
    const shirt = await counted(small, 3, 900);
    await world.addAt(depot, { variantId: small, quantity: 7 });
    await counted(medium, 0);

    await world.moveToOption(shirt, { toVariantId: medium, quantity: 7, locationId: toSnowflake(depot) });
    const tooMany = world.moveToOption(shirt, { toVariantId: medium, quantity: 4 });

    await expect(tooMany).rejects.toBeInstanceOf(NotEnoughOnShelfError);
    expect(await world.placesOf(medium)).toMatchObject({ [depot]: 7 });
    expect(await world.placesOf(small)).toMatchObject({ [MAIN_LOCATION.id]: 3 });
  });

  it('empties an option that was removed, and fills none', async () => {
    const [gone, kept] = [await counted(small, 2, 900), await counted(medium, 2, 900)];
    world.remove(small);

    await expect(world.moveToOption(kept, { toVariantId: small, quantity: 1 })).rejects.toBeInstanceOf(
      OptionRemovedError,
    );
    await world.moveToOption(gone, { toVariantId: medium, quantity: 2 });

    expect([goodsOf(small)[0], goodsOf(medium)[0]]).toEqual([0, 4]);
  });

  it('is refused to itself, to another product and to an option that is not counted', async () => {
    const shirt = await counted(small, 2, 900);
    world.variant('50', '10');
    await counted('50', 0);

    for (const toVariantId of [small, '50' as Snowflake, '99' as Snowflake]) {
      await expect(world.moveToOption(shirt, { toVariantId, quantity: 1 })).rejects.toBeInstanceOf(
        StockItemNotFoundError,
      );
    }
    await expect(world.moveToOption(shirt, { toVariantId: medium, quantity: 1 })).rejects.toBeInstanceOf(
      OptionNotCountedError,
    );
  });

  it('is done once for one key', async () => {
    const shirt = await counted(small, 4, 900);
    await counted(medium, 0);
    const request = { key: 'one', target: 'move', body: {} };

    const outcomes = [
      await world.moveToOption(shirt, { toVariantId: medium, quantity: 2 }, { request }),
      await world.moveToOption(shirt, { toVariantId: medium, quantity: 2 }, { request }),
    ];

    expect(outcomes).toEqual(['moved', 'repeated']);
    expect(goodsOf(medium)[0]).toBe(2);
  });
});
