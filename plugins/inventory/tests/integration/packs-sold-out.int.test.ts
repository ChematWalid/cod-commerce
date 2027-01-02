import { makePack } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { VendureShelf } from '../../infrastructure/vendure-shelf';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { soldOutKit } from './sold-out-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(913);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const sale = soldOutKit(dispatching);
const { inTransaction, record, draftFor } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });

const COLOURS = { sku: 'CO', optionGroups: [{ name: 'Color', values: ['Red', 'Blue'] }] };

interface Goods {
  readonly productId: string;
  readonly variantId: string;
  readonly itemId: string;
}
type Take = () => Promise<unknown>;

function meetingOf(expected: number): () => Promise<void> {
  let arrived = 0;
  let open: () => void = () => undefined;
  const everyone = new Promise<void>((resolve) => {
    open = resolve;
  });
  return () => {
    arrived += 1;
    if (arrived === expected) open();
    return everyone;
  };
}

describe('stock tells when a pack falls short (D6715)', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b, storeOf } = kit;

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  let buyers = 0;
  const aBuyer = (): string => `055591${String((buyers += 1)).padStart(4, '0')}`;
  const countedShirt = async (name: string, quantity: number): Promise<Goods> => {
    const product = await stock.productOf(`${name} shirt`);
    const { id: itemId } = await stock.counted({ variantId: product.variantId, quantity });
    return { ...product, itemId };
  };
  const packOf = async (name: string, variantIds: readonly string[], quantity: number, business = a()) => {
    const { productId, variantId: packVariantId } = await stock.productOf(`${name} pack`);
    const where = { business, store: storeOf(business), packVariantId };
    await makePack((sql, parameters) => kit.sql(sql, [...parameters]), where, [{ variantIds, quantity }]);
    return productId;
  };
  const isSoldOut = async (productId: string): Promise<readonly [boolean, boolean]> => [
    (await sale.viewOf(productId)).soldOut,
    await sale.inSoldOutTab(productId),
  ];
  const lose = async ({ itemId }: Goods, at: object = {}): Promise<void> => {
    const answer = await stock.adjust(itemId, { delta: -1, reason: 'theft_or_loss', ...at });
    expect(answer.status, answer.text).toBe(200);
  };
  const oneMovedToADepot = async ({ variantId }: Goods): Promise<string> => {
    const [fromLocationId, toLocationId] = [await places.defaultId(), await stock.located()];
    const answer = await stock.transfer({ variantId, fromLocationId, toLocationId, quantity: 1 });
    expect(answer.status, answer.text).toBe(204);
    return toLocationId;
  };

  it('needs 4: from 4 to 3 the product is told once and the pack is sold out; back at 4 once more', async () => {
    const shirt = await countedShirt('Needs four', 4);
    const pack = await packOf('Needs four', [shirt.variantId], 4);
    const before = await isSoldOut(pack);
    const placed: Awaited<ReturnType<typeof kit.ordered>>[] = [];

    const toldShort = await sale.toldBy(shirt.productId, async () =>
      placed.push(await kit.ordered(shirt.variantId, 1)),
    );
    const short = [await isSoldOut(pack), await isSoldOut(shirt.productId)];
    const toldBack = await sale.toldBy(shirt.productId, async () => {
      for (const order of placed) await kit.cancelOrder(order);
    });

    expect(before).toEqual([false, false]);
    expect([toldShort, short]).toEqual([
      1,
      [
        [true, true],
        [false, false],
      ],
    ]);
    expect([toldBack, await isSoldOut(pack)]).toEqual([1, [false, false]]);
  });

  it('goes on with the option its product became: 5 fill a pack of 2, and 1 left of it does not', async () => {
    const shirt = await countedShirt('Now in sizes', 5);
    const pack = await packOf('Now in sizes', [shirt.variantId], 2);

    await sale.save(shirt.productId, {
      optionGroups: [{ name: 'Size', values: ['S', 'M'] }],
      becomes: [{ variantId: shirt.variantId, optionValues: ['S'] }],
    });
    const afterTheChange = await isSoldOut(pack);
    await kit.ordered(shirt.variantId, 4);

    expect([afterTheChange, await isSoldOut(pack)]).toEqual([
      [false, false],
      [true, true],
    ]);
  });

  it('from 5 to 4 tells nothing', async () => {
    const shirt = await countedShirt('Five to four', 5);
    const pack = await packOf('Five to four', [shirt.variantId], 4);

    expect(await sale.toldBy(shirt.productId, () => kit.ordered(shirt.variantId, 1))).toBe(0);
    expect(await isSoldOut(pack)).toEqual([false, false]);
  });

  it('adds up the locations of the store: a transfer tells nothing, the unit sold from the depot does', async () => {
    const shirt = await countedShirt('One here, one there', 2);
    const pack = await packOf('One here, one there', [shirt.variantId], 2);
    const depots: string[] = [];

    const toldMoved = await sale.toldBy(shirt.productId, async () => depots.push(await oneMovedToADepot(shirt)));
    const spread = await isSoldOut(pack);
    const toldGone = await sale.toldBy(shirt.productId, () => lose(shirt, { locationId: depots[0] }));

    expect([toldMoved, spread]).toEqual([0, [false, false]]);
    expect([toldGone, await isSoldOut(pack)]).toEqual([1, [true, true]]);
  });

  describe.each([
    [
      'units leave two locations',
      async (goods: Goods): Promise<Take[]> => {
        const locationId = await oneMovedToADepot(goods);
        return [() => lose(goods), () => lose(goods, { locationId })];
      },
    ],
    [
      'two buyers order',
      ({ variantId }: Goods): Promise<Take[]> =>
        Promise.resolve([aBuyer(), aBuyer()].map((phone) => () => kit.ordered(variantId, 1, a(), phone))),
    ],
  ] as const)('when %s at once', (way, takesOf) => {
    const bothAtOnce = async (goods: Goods): Promise<number> => {
      const takes = await takesOf(goods);
      return sale.toldBy(goods.productId, async () => {
        const settled = await kit.whileHeld(LOCK_LEVEL_SQL, goods.variantId, takes);
        expect(settled).toEqual(takes.map(() => expect.objectContaining({ status: 'fulfilled' }) as unknown));
      });
    };

    it('the one that takes the last unit of a product tells', async () => {
      const shirt = await countedShirt(`Last two, ${way}`, 2);

      expect(await bothAtOnce(shirt)).toBe(1);
      expect(await isSoldOut(shirt.productId)).toEqual([true, true]);
    });

    it('the one that leaves a pack short tells', async () => {
      const shirt = await countedShirt(`Three for a pack of two, ${way}`, 3);
      const pack = await packOf(`Three for a pack of two, ${way}`, [shirt.variantId], 2);

      expect(await bothAtOnce(shirt)).toBe(1);
      expect([await isSoldOut(pack), await isSoldOut(shirt.productId)]).toEqual([
        [true, true],
        [false, false],
      ]);
    });
  });

  it('a red and a blue leave in two open transactions: both tell and the pack is sold out in the list', async () => {
    const { productId } = await stock.productOf('Red and blue', COLOURS);
    const [red = '', blue = ''] = (await sale.viewOf(productId)).variants.map(({ id }) => id);
    await stock.counted({ variantId: red, quantity: 2 });
    await stock.counted({ variantId: blue, quantity: 1 });
    const pack = await packOf('Red and blue', [red, blue], 2);
    const before = await isSoldOut(pack);
    const bothMeasured = meetingOf(2);
    const leaves = (variantId: string): Promise<void> =>
      inTransaction(a(), async (scope) => {
        await suite.app.get(VendureShelf).lock(scope, [variantId]);
        const item = { ...draftFor(a()).item, variantId };
        await record(scope, draftFor(a(), { item, direction: 'out', quantity: 1, reason: 'theft_or_loss' }));
        await bothMeasured();
      });

    const told = await sale.toldBy(productId, () => Promise.all([leaves(red), leaves(blue)]));

    expect(before).toEqual([false, false]);
    expect([told, await isSoldOut(pack), await isSoldOut(productId)]).toEqual([2, [true, true], [false, false]]);
  });

  it("A's sale is measured against A's packs only and tells nothing in B", async () => {
    const mine = await countedShirt('Same name', 5);
    await stock.asOwnerOf(b());
    const theirs = await countedShirt('Same name', 5);
    await packOf('Same name', [theirs.variantId], 5, b());
    await packOf('Forged', [mine.variantId], 5, b());
    await stock.asOwnerOf(a());

    const told: number[] = [];
    const toldTheirs = await sale.toldBy(theirs.productId, async () => {
      told.push(await sale.toldBy(mine.productId, () => kit.ordered(mine.variantId, 1)));
    });

    expect([...told, toldTheirs]).toEqual([0, 0]);
  });
});
