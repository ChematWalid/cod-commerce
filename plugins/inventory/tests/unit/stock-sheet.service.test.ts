import {
  INVENTORY_ERROR_CODES as C,
  STOCK_QUANTITY_MAX,
  STOCK_SHEET_MAX_ROWS,
  STOCK_SHEET_PART_MAX,
  type StockSheetResult,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { EVERY_RIGHT, SheetWorld, WITHOUT_LOCATIONS_RIGHT } from '../fakes/sheet-world';

const HEADER = 'variant_id,sku,quantity,low_quantity,price';

describe('a stock sheet', () => {
  let world: SheetWorld;
  const problemsOf = async (...rows: readonly string[]) =>
    (await world.review([HEADER, ...rows])).problems.map(({ row, problem }) => [row, problem]);
  const applied = async (...rows: readonly string[]) => {
    const sheet = [HEADER, ...rows];
    return world.confirm(sheet, await world.review(sheet));
  };
  const onHand = (variantId: string) => world.shelf.get(variantId)?.onHand;

  beforeEach(async () => {
    world = new SheetWorld();
    world.variant('41');
    world.variant('42');
    await world.add({ variantId: '41', quantity: 5, price: 900, lowQuantity: 2 });
    world.movements.length = 0;
    world.activities.length = 0;
  });

  it('shows what each row changes, and counts the rows that change nothing', async () => {
    world.variant('43');
    await world.add({ variantId: '43', quantity: 1 });

    const { changes, problems, unchangedRows } = await world.review([HEADER, '41,,3,,950', '43,,1,,']);

    expect(changes.map(({ view }) => view)).toEqual([
      expect.objectContaining({
        row: 2,
        variantId: '41',
        now: { quantity: 5, lowQuantity: 2, price: 900 },
        next: { quantity: 3, lowQuantity: 2, price: 950 },
      }),
    ]);
    expect([problems, unchangedRows]).toEqual([[], [3]]);
  });

  it('sets a count as a stock count by the difference', async () => {
    expect(await applied('41,,3,,')).toEqual({ appliedCount: 1, problems: [] });

    expect(onHand('41')).toBe(3);
    expect(world.told()).toEqual([['stock_count', 'shelf', 'out', 2]]);
  });

  describe('of a product held at several locations, by a member who may not see them', () => {
    const rights = WITHOUT_LOCATIONS_RIGHT;

    it('sets the total, and the default location takes the difference', async () => {
      const depot = world.depot();
      world.shelf.set('41', { onHand: 9, allocated: 0, isCounted: true });
      world.rows.setUnits('41', depot, 4);
      const sheet = [HEADER, '41,,7,,'];

      await world.confirm(sheet, await world.review(sheet, rights), rights);

      expect([onHand('41'), await world.placesOf('41')]).toEqual([7, { 5: 3, [depot]: 4 }]);
      expect(world.toldPlaces()).toEqual([['shelf', 'out', 2, '5']]);
    });

    it('refuses a total the default location cannot give, in the preview and when applied', async () => {
      const depot = world.depot();
      const sheet = [HEADER, '41,,3,,'];
      const review = await world.review(sheet, rights);
      world.rows.setUnits('41', depot, 4);

      expect((await world.review(sheet, rights)).problems.map(({ problem }) => problem)).toEqual(['held-elsewhere']);
      expect((await world.confirm(sheet, review, rights)).problems).toEqual([[2, 'held-elsewhere']]);
      expect([onHand('41'), await world.placesOf('41')]).toEqual([5, { 5: 1, [depot]: 4 }]);
    });
  });

  it('records a first count as stock_count, never as received', async () => {
    await applied('42,,4,1,700');

    expect(world.told()).toEqual([['stock_count', 'shelf', 'in', 4]]);
    expect(world.itemOf('42')).toMatchObject({ unitCost: 700, lowQuantity: 1 });
  });

  it('moves nothing when it says what the shelf holds', async () => {
    expect(await applied('41,,5,2,900')).toEqual({ appliedCount: 0, problems: [] });
    expect(world.movements).toEqual([]);
  });

  it('counts every location, for it says the total of the product', async () => {
    await applied('41,,3,,', '42,,4,,');

    expect(world.counted).toEqual(['41 every-location', '42 every-location']);
  });

  it('changes a price without counting the shelf', async () => {
    await applied('41,,5,,950');

    expect(world.told()).toEqual([['price_change', 'shelf', 'none', 0]]);
    expect(world.counted).toEqual([]);
  });

  it('refuses a bad row alone and applies the others', async () => {
    const { appliedCount, problems } = await applied('41,,3,,', '42,,=1+1,,', '77,,1,,', ',none,1,,');

    expect([appliedCount, problems]).toEqual([
      1,
      [
        [3, 'not-a-whole-number'],
        [4, 'not-found'],
        [5, 'not-found'],
      ],
    ]);
    expect(onHand('41')).toBe(3);
  });

  it('refuses a negative count, one past the most, and a figure that is none', async () => {
    const past = String(STOCK_QUANTITY_MAX + 1);

    expect(await problemsOf('41,,-1,,')).toEqual([[2, 'quantity']]);
    expect(await problemsOf(`41,,${past},,`)).toEqual([[2, 'quantity']]);
    expect(await problemsOf('41,,,,')).toEqual([[2, 'quantity']]);
    expect(await problemsOf('41,,5,-1,')).toEqual([[2, 'low-quantity']]);
    expect(await problemsOf('41,,5,,1.5')).toEqual([[2, 'not-a-whole-number']]);
  });

  it.each([
    ['1.000,,', 'quantity'],
    ['5,2.000,', 'low_quantity'],
    ['5,,#REF!', 'price'],
  ])('names the cell of %s that is no whole number', async (figures, column) => {
    const { problems } = await world.review([HEADER, `41,,${figures}`]);

    expect(problems).toEqual([expect.objectContaining({ problem: 'not-a-whole-number', column })]);
  });

  it('keeps a low level whose cell is empty, and says how many', async () => {
    const sheet = [HEADER, '41,,3,,', '42,,1,,'];
    const seen = await world.review(sheet);
    await world.confirm(sheet, seen);

    expect(seen.keptLowQuantityCount).toBe(1);
    expect((await world.review(['variant_id,quantity', '41,1'])).keptLowQuantityCount).toBe(0);
    expect(world.itemOf('41').lowQuantity).toBe(2);
  });

  it('applies a thousand rows over several requests, goes on after a failure, and tells every row left out', async () => {
    const ids = Array.from({ length: STOCK_SHEET_MAX_ROWS }, (_, index) => world.variant(String(1_000 + index)));
    const bad = [1, 501, 1_000];
    const sheet = [HEADER, ...ids.map((id, index) => `${id},,${bad.includes(index + 1) ? 'x' : '7'},,`)];
    const seen = Object.fromEntries(
      (await world.review(sheet)).changes.map(({ view }) => [view.variantId, view.version]),
    );
    const results = [];
    let after: number | null = 0;
    while (after !== null) {
      if (results.length === 4) {
        world.onProductLock = () => {
          throw new Error('the database went away');
        };
        await expect(world.confirmPart(sheet, seen, { after })).rejects.toThrow('went away');
        world.onProductLock = () => undefined;
      }
      const result: StockSheetResult = await world.confirmPart(sheet, seen, { after });
      results.push(result);
      after = result.nextAfter;
    }

    expect(Math.max(...results.map(({ appliedCount }) => appliedCount))).toBe(STOCK_SHEET_PART_MAX);
    expect(results.map(({ leftCount }) => leftCount)).toEqual([897, 797, 697, 597, 497, 397, 297, 197, 97, 0]);
    expect(results.flatMap(({ problems }) => problems.map(({ row }) => row))).toEqual(bad.map((row) => row + 1));
    expect(world.movements).toHaveLength(STOCK_SHEET_MAX_ROWS - bad.length);
  });

  it('leaves out a product deleted while it is applied and goes on with the others', async () => {
    const sheet = [HEADER, '41,,3,,', '42,,4,,'];
    const seen = await world.review(sheet);
    world.onProductLock = () => {
      world.remove('41');
    };

    expect(await world.confirm(sheet, seen)).toEqual({ appliedCount: 1, problems: [[2, 'not-found']] });
    expect(onHand('42')).toBe(4);
  });

  it('finds a variant by its SKU, and refuses a SKU two variants share', async () => {
    world.variant('44', '144', 'TWIN');
    world.variant('45', '145', 'TWIN');

    const { changes, problems } = await world.review([HEADER, ',S41,3,,', ',TWIN,3,,']);

    expect(changes.map(({ view }) => view.variantId)).toEqual(['41']);
    expect(problems.map(({ problem }) => problem)).toEqual(['sku-ambiguous']);
  });

  it('refuses every row of a variant it names twice, by id or by SKU', async () => {
    expect(await problemsOf('41,,3,,', ',S41,4,,')).toEqual([
      [2, 'named-twice'],
      [3, 'named-twice'],
    ]);
  });

  it('refuses a pack and names what is in it', async () => {
    world.pack('60', ['141']);

    const { problems } = await world.review([HEADER, '60,,3,,']);

    expect(problems).toEqual([
      expect.objectContaining({ problem: 'pack', products: [{ productId: '141', name: 'P141' }] }),
    ]);
  });

  it('starts no count while an order of the variant is being sent, and still counts the others', async () => {
    const sent = { isBeingSent: true, isWaitingItsTurn: false, isInDoubt: false };
    world.openShipments.set('42', { codOrderId: '70', orderNumber: '1001', ...sent });

    const hidden = await world.review([HEADER, '41,,3,,', '42,,4,,']);
    world.visibleOrderIds.add('70');
    const named = await world.review([HEADER, '42,,4,,']);

    expect(hidden.changes).toHaveLength(1);
    expect(hidden.problems).toEqual([expect.objectContaining({ problem: 'order-being-sent', orderNumber: null })]);
    expect(named.problems).toEqual([expect.objectContaining({ orderNumber: '1001' })]);
  });

  it('leaves a variant out by its own reason while an order of it waits to be sent', async () => {
    const waiting = { isBeingSent: false, isWaitingItsTurn: true, isInDoubt: false };
    world.openShipments.set('42', { codOrderId: '70', orderNumber: '1001', ...waiting });

    const { problems } = await world.review([HEADER, '42,,4,,']);

    expect(problems).toEqual([expect.objectContaining({ problem: 'order-waiting' })]);
  });

  it('never undoes a sale made after the preview', async () => {
    const sheet = [HEADER, '41,,8,,', '42,,4,,'];
    const seen = await world.review(sheet);
    world.shelf.set('41', { onHand: 4, allocated: 0, isCounted: true });

    const { appliedCount, problems } = await world.confirm(sheet, seen);

    expect([appliedCount, problems]).toEqual([1, [[2, 'stock-moved']]]);
    expect([onHand('41'), onHand('42')]).toEqual([4, 4]);
  });

  it('does not put back what was sold of a row the preview called unchanged', async () => {
    const sheet = [HEADER, '41,,5,,'];
    const seen = await world.review(sheet);
    world.shelf.set('41', { onHand: 4, allocated: 0, isCounted: true });

    expect((await world.confirm(sheet, seen)).problems).toEqual([[2, 'stock-moved']]);
    expect(onHand('41')).toBe(4);
  });

  it('leaves alone a shelf counted by hand since, though it holds as many', async () => {
    const sheet = [HEADER, '41,,8,,'];
    const seen = await world.review(sheet);
    await world.adjust(world.itemOf('41').id, { delta: 0, reason: 'stock_count' });

    expect((await world.confirm(sheet, seen)).problems).toEqual([[2, 'stock-moved']]);
  });

  it('writes nothing the second time it is confirmed', async () => {
    const sheet = [HEADER, '41,,3,,', '42,,4,,'];
    const seen = await world.review(sheet);
    await world.confirm(sheet, seen);
    const once = [...world.movements];

    expect(await world.confirm(sheet, seen)).toEqual({ appliedCount: 0, problems: [] });
    expect(world.movements).toEqual(once);
  });

  it.each([
    ['a price', '41,,5,,950', { ...EVERY_RIGHT, editsPrices: false }, C.SHEET_PRICE_FORBIDDEN],
    ['a low level', '41,,5,3,', { ...EVERY_RIGHT, editsLowLevels: false }, C.SHEET_LOW_LEVEL_FORBIDDEN],
  ])('is refused whole when it changes %s without the key', async (_case, row, rights, code) => {
    await expect(world.review([HEADER, '42,,4,,', row], rights)).rejects.toMatchObject({ code });
  });

  it('passes without those keys when it only repeats prices and low levels', async () => {
    const rights = { seesPrices: true, editsPrices: false, editsLowLevels: false };

    expect((await world.review([HEADER, '41,,4,2,900'], rights)).changes).toHaveLength(1);
  });

  it('tells no price to a member who may not see one', async () => {
    const rights = { seesPrices: false, editsPrices: false, editsLowLevels: true };

    const { changes } = await world.review(['variant_id,quantity', '41,3'], rights);

    expect(JSON.stringify(changes.map(({ view }) => view))).not.toMatch(/price|900/u);
  });
});
