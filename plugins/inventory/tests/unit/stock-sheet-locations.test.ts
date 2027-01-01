import { INVENTORY_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { SheetWorld, WITHOUT_LOCATIONS_RIGHT } from '../fakes/sheet-world';

const HEADER = 'variant_id,sku,quantity,low_quantity,price';

describe('a stock sheet with a location column', () => {
  let world: SheetWorld;
  const COLUMNS = 'variant_id,location,quantity,low_quantity,price';
  let depot = '';
  const run = async (...rows: readonly string[]) => {
    const sheet = [COLUMNS, ...rows];
    return world.confirm(sheet, await world.review(sheet));
  };
  const onHand = (variantId: string) => world.shelf.get(variantId)?.onHand;
  const problemsAt = async (...rows: readonly string[]) =>
    (await world.review([COLUMNS, ...rows])).problems.map(({ row, problem }) => [row, problem]);

  beforeEach(async () => {
    world = new SheetWorld();
    world.variant('41');
    await world.add({ variantId: '41', quantity: 5, price: 900, lowQuantity: 2 });
    world.movements.length = 0;
    depot = world.depot();
    world.shelf.set('41', { onHand: 9, allocated: 0, isCounted: true });
    world.rows.setUnits('41', depot, 4);
  });

  it('counts each row at its location, named or by id', async () => {
    expect(await run(`41,My store,6,,`, `41,${depot},1,,`)).toEqual({ appliedCount: 2, problems: [] });

    expect([onHand('41'), await world.placesOf('41')]).toEqual([7, { 5: 6, [depot]: 1 }]);
  });

  it('moves nothing when the figures are those of the export', async () => {
    const review = await world.review([COLUMNS, '41,My store,5,2,900', `41,${depot},4,2,900`]);

    expect([review.changes, review.unchangedRows, review.problems]).toEqual([[], [2, 3], []]);
  });

  it.each([
    ['an unknown location', 'Nowhere', 'location-not-found'],
    ['a blank cell', '', 'location-not-found'],
    ['a name two locations have', 'Depot', 'location-ambiguous'],
  ])('refuses %s', async (_case, cell, problem) => {
    world.depot('9');

    expect(await problemsAt(`41,${cell},1,,`)).toEqual([[2, problem]]);
  });

  it('refuses one variant twice at one location', async () => {
    expect(await problemsAt('41,My store,1,,', '41,5,2,,')).toEqual([
      [2, 'named-twice'],
      [3, 'named-twice'],
    ]);
  });

  it('takes a price both rows change once, and refuses two different ones', async () => {
    expect(await problemsAt('41,My store,5,,950', `41,${depot},4,,960`)).toEqual([[3, 'figures-differ']]);
    expect(await run('41,My store,5,,950', `41,${depot},4,,950`)).toMatchObject({ problems: [] });

    expect(world.told().filter(([reason]) => reason === 'price_change')).toHaveLength(1);
  });

  it('counts every row after a price change at the new price', async () => {
    await run('41,My store,6,,950', `41,${depot},1,,950`);

    expect(world.movements.map(({ unitCost, previousUnitCost }) => [unitCost, previousUnitCost])).toEqual([
      [950, 900],
      [950, null],
    ]);
  });

  it('is needed where the store has two locations', async () => {
    await expect(world.review([HEADER, '41,,3,,'])).rejects.toMatchObject({ code: C.SHEET_LOCATION_MISSING });
  });

  it('is refused from a member who may not see locations', async () => {
    await expect(world.review([COLUMNS, '41,My store,3,,'], WITHOUT_LOCATIONS_RIGHT)).rejects.toMatchObject({
      code: C.SHEET_LOCATION_FORBIDDEN,
    });
  });
});
