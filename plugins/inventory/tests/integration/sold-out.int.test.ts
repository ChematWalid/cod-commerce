import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { quoteOf } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { refusedQuote } from './refused-quote';
import { soldOutKit } from './sold-out-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1007);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const buyers = orderProcessKit(suite);
const sale = soldOutKit(dispatching);

const SIZES = { sku: 'SZ', optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }] };

describe('sold out follows stock', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await stock.asOwnerOf(kit.a());
  });

  const countedProduct = async (title: string, quantity: number) => {
    const product = await stock.productOf(title);
    const { id: itemId } = await stock.counted({ variantId: product.variantId, quantity });
    return { ...product, itemId };
  };

  it('is sold out when its last sellable unit is ordered, and back when that order is cancelled', async () => {
    const { productId, variantId } = await countedProduct('Last two', 2);
    const placed: Awaited<ReturnType<typeof kit.ordered>>[] = [];

    const toldOut = await sale.toldBy(productId, async () => placed.push(await kit.ordered(variantId)));
    const out = [(await sale.viewOf(productId)).soldOut, await sale.inSoldOutTab(productId)];
    const toldBack = await sale.toldBy(productId, async () => {
      for (const order of placed) await kit.cancelOrder(order);
    });
    const back = [(await sale.viewOf(productId)).soldOut, await sale.inSoldOutTab(productId)];

    expect([toldOut, ...out]).toEqual([1, true, true]);
    expect([toldBack, ...back]).toEqual([1, false, false]);
  });

  it('sends nothing for an order that leaves something to sell', async () => {
    const { productId, variantId } = await countedProduct('Plenty', 5);

    expect(await sale.toldBy(productId, () => kit.ordered(variantId))).toBe(0);
  });

  it('sends one event when an adjustment takes the last unit, and one when goods arrive', async () => {
    const { productId, itemId } = await countedProduct('Adjusted', 1);

    const lost = await sale.toldBy(productId, () => stock.adjust(itemId, { delta: -1, reason: 'theft_or_loss' }));
    const received = await sale.toldBy(productId, () => stock.add(itemId, { quantity: 2 }));

    expect([lost, received]).toEqual([1, 1]);
  });

  it('sends nothing for the dispatch of units the order held', async () => {
    const { productId, variantId } = await countedProduct('Dispatched last', 2);
    const order = await kit.ordered(variantId);

    expect(await sale.toldBy(productId, () => kit.handed(order))).toBe(0);
    expect((await sale.viewOf(productId)).soldOut).toBe(true);
  });

  it('marks the one size of three that is out, not the product, and tells it once', async () => {
    const { productId } = await stock.productOf('Three sizes', SIZES);
    const [small = '', medium = '', large = ''] = (await sale.viewOf(productId)).variants.map(({ id }) => id);
    for (const variantId of [small, medium, large]) await stock.counted({ variantId, quantity: 2 });

    const told = await sale.toldBy(productId, () => kit.ordered(medium));

    const view = await sale.viewOf(productId);
    expect([told, view.soldOut, view.countedFromStock]).toEqual([1, false, true]);
    expect(view.variants.filter(({ soldOut }) => soldOut).map(({ id }) => id)).toEqual([medium]);
  });

  it('tells the storefront when counting stops and when it starts again', async () => {
    const { productId, variantId, itemId } = await countedProduct('Counted no more', 0);

    const stopped = await sale.toldBy(productId, () => stock.stop(itemId));
    const view = await sale.viewOf(productId);
    const started = await sale.toldBy(productId, () => stock.counted({ variantId, quantity: 0 }));

    expect([stopped, started]).toEqual([1, 1]);
    expect([view.soldOut, view.countedFromStock]).toEqual([false, false]);
  });

  const stoppable = [
    ['counted', async (title: string) => countedProduct(title, 0)],
    [
      'uncounted, sold out by the switch',
      async (title: string) => {
        const product = await stock.productOf(title);
        await sale.save(product.productId, { settings: { soldOut: true } });
        return product;
      },
    ],
  ] as const;

  it.each(stoppable)(
    'quotes a %s product as sold out once orders are stopped, until they resume',
    async (kind, make) => {
      const { productId, variantId } = await make(`Stopped, ${kind}`);
      const store = kit.storeOf(kit.a());

      await sale.ordersOf(productId, 'stop');
      const quote = await buyers.buyerQuote(store, variantId);
      await sale.ordersOf(productId, 'resume');

      expect(quote).toMatchObject(refusedQuote(variantId));
      await expect(buyers.place(store, variantId, 1)).resolves.toMatchObject({
        codOrderId: expect.any(String) as string,
      });
    },
  );

  it.each(stoppable)('refuses a %s product whose orders are stopped while one is being placed', async (kind, make) => {
    const { productId, variantId } = await make(`Stopped late, ${kind}`);

    const refused = await buyers.submitAround(kit.storeOf(kit.a()), variantId, () => sale.ordersOf(productId, 'stop'));

    expect(refused.status).toBe(409);
    expect(quoteOf(refused)).toMatchObject(refusedQuote(variantId));
  });

  it('refuses an order when the last unit goes while it is being placed', async () => {
    const { productId, variantId, itemId } = await countedProduct('Last unit gone', 1);
    await sale.save(productId, { settings: { allowOutOfStockOrders: false } });

    const seen: unknown[] = [];

    const refused = await buyers.submitAround(kit.storeOf(kit.a()), variantId, async () => {
      const lost = await stock.adjust(itemId, { delta: -1, reason: 'theft_or_loss' });
      seen.push(lost.status, await buyers.stockOf(variantId));
    });

    expect(seen).toEqual([200, { onHand: 0, allocated: 0 }]);
    expect(refused.status).toBe(409);
    expect(quoteOf(refused)).toMatchObject(refusedQuote(variantId));
  });

  it("neither stops nor tells of B's product when A stops and sells out its own", async () => {
    const mine = await stock.productOf('Same name');
    await sale.save(mine.productId, { settings: { soldOut: true } });
    await stock.asOwnerOf(kit.b());
    const theirs = await stock.productOf('Same name');
    await sale.save(theirs.productId, { settings: { soldOut: true } });
    await stock.asOwnerOf(kit.a());

    const told = await sale.toldBy(theirs.productId, () => sale.ordersOf(mine.productId, 'stop'));

    expect(told).toBe(0);
    expect(await buyers.buyerQuote(kit.storeOf(kit.a()), mine.variantId)).toMatchObject(refusedQuote(mine.variantId));
    await expect(buyers.place(kit.storeOf(kit.b()), theirs.variantId, 1)).resolves.toBeDefined();
  });
});
