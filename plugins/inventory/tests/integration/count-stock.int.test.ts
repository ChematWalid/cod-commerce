import { StockRowLocks } from '@cod/plugin-order-intake';
import type { StockItemView } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { COUNTING_QUEUE, untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { orderDispatchKit } from '../../../order-ops/tests/integration/order-dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { refusedQuote } from './refused-quote';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1016);
const orders = orderEditKit(suite);
const buyers = orderProcessKit(suite);
const kit = dispatchKit(suite, orders);
const dispatches = orderDispatchKit(suite, orders);
const stock = stockApiKit(kit);
const ANY_QUERY = '';

describe('counting stock', { timeout: TEST_TIMEOUT_MS }, () => {
  const business = () => suite.fixtures.a;
  const store = () => business().stores[0];
  const confirmed = async (variantId: string, quantity: number) => {
    const order = await buyers.place(store(), variantId, quantity);
    await buyers.move(store(), order.orderId, 'Confirmed');
    return { ...order, storeId: store().id };
  };

  beforeAll(async () => {
    await stock.asOwnerOf(business());
  });

  it('starts with a received movement, its note, its price and one event', async () => {
    const { variantId } = await stock.productOf('First count');

    const item = await stock.counted({ variantId, quantity: 5, price: 900, lowQuantity: 2 });

    const counts = { onHand: 5, allocated: 0, sellable: 5, damaged: 0, lowQuantity: 2, price: 900 };
    expect(item).toEqual({ id: item.id, variantId, ...counts });
    expect(await stock.journalOf(variantId)).toEqual([
      {
        reason: 'received',
        bucket: 'shelf',
        direction: 'in',
        quantity: 5,
        unitCost: 900,
        previousUnitCost: null,
        note: 'Initial inventory creation (batch)',
      },
    ]);
    expect(await stock.eventsOf(variantId)).toEqual(['received']);
  });

  it('starts at 0, and refuses a missing quantity', async () => {
    const { variantId } = await stock.productOf('Counted at zero');

    const missing = await stock.batch([{ variantId }]);
    const item = await stock.counted({ variantId, quantity: 0 });

    expect([missing.status, missing.body['code']]).toEqual([422, 'inventory.invalid-input']);
    expect(item.onHand).toBe(0);
    expect(await stock.journalOf(variantId)).toEqual([expect.objectContaining({ direction: 'none', quantity: 0 })]);
  });

  it('keeps what open orders hold, and a dispatch takes only its own', async () => {
    const { variantId } = await stock.productOf('Ordered before');
    const leaving = await confirmed(variantId, 2);
    await confirmed(variantId, 1);

    const item = await stock.counted({ variantId, quantity: 5 });
    expect(item).toMatchObject({ onHand: 5, allocated: 3, sellable: 2 });

    await dispatches.opened(business(), leaving);
    expect(await orders.stockOf(variantId)).toEqual({ onHand: 3, allocated: 1 });
  });

  it('leaves nothing for a new buyer when open orders hold every unit, yet lets the older order go', async () => {
    const settings = { allowOutOfStockOrders: false, isFragile: false, allowParcelOpening: false, soldOut: false };
    const quantityRules = { enabled: false, min: 1, step: 1 };
    const { variantId } = await stock.productOf('All promised', { settings: { ...settings, quantityRules } });
    const older = await confirmed(variantId, 5);

    const item = await stock.counted({ variantId, quantity: 5 });

    expect(item.sellable).toBe(0);
    expect(await buyers.buyerQuote(store(), variantId)).toMatchObject(refusedQuote(variantId));
    await dispatches.opened(business(), older);
    expect(await orders.stockOf(variantId)).toEqual({ onHand: 0, allocated: 0 });
  });

  it('keeps selling past the shelf where the product allows it', async () => {
    const { variantId } = await stock.productOf('Backorders');
    await stock.counted({ variantId, quantity: 0 });

    await expect(buyers.place(store(), variantId, 1)).resolves.toMatchObject({ orderId: expect.any(String) as string });
  });

  const whileCountedElsewhere = async <T>(variantId: string, waiting: number, request: () => Promise<T>) => {
    const other = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await other.connect();
    await other.startTransaction();
    try {
      await other.query(`SELECT ${COUNTING_QUEUE}, $1::int)`, [variantId]);
      const answering = request();
      await untilSessionsWaitOnALock(suite.app, COUNTING_QUEUE, 1);
      await untilSessionsWaitOnALock(suite.app, ANY_QUERY, waiting);
      await other.commitTransaction();
      return await answering;
    } finally {
      if (other.isTransactionActive) await other.rollbackTransaction();
      await other.release();
    }
  };

  it('waits for an order in flight and counts in what it holds', async () => {
    const { variantId } = await stock.productOf('Order in flight');
    const locks = suite.app.get(StockRowLocks);
    const lockForOrder = locks.lockForOrder.bind(locks);
    const counting: Promise<StockItemView>[] = [];
    vi.spyOn(locks, 'lockForOrder').mockImplementationOnce(async (...order) => {
      const locked = await lockForOrder(...order);
      counting.push(stock.counted({ variantId, quantity: 4 }));
      await untilSessionsWaitOnALock(suite.app, COUNTING_QUEUE, 1);
      return locked;
    });

    await buyers.place(store(), variantId, 2);

    expect(await Promise.all(counting)).toEqual([expect.objectContaining({ onHand: 4, allocated: 2, sellable: 2 })]);
  });

  it("does not let a line that sold more than it held lower another order's hold", async () => {
    const { variantId } = await stock.productOf('Capped');
    const capped = await confirmed(variantId, 2);
    const fulfilmentId = await dispatches.opened(business(), capped);
    await dispatches.ship(business(), { ...capped, fulfilmentId });
    await kit.api().sql(
      `UPDATE stock_movement SET quantity = 1 WHERE type = 'ALLOCATION'
         AND "orderLineId" IN (SELECT id FROM order_line WHERE "orderId" = $1)`,
      [capped.orderId],
    );
    await confirmed(variantId, 3);

    expect(await stock.counted({ variantId, quantity: 5 })).toMatchObject({ onHand: 5, allocated: 3 });
  });

  it("follows the server's default for a variant that has no setting of its own", async () => {
    const { variantId } = await stock.productOf('By default');
    await kit.api().sql(`UPDATE product_variant SET "trackInventory" = 'INHERIT' WHERE id = $1`, [variantId]);

    await stock.counted({ variantId, quantity: 5 });

    expect(await orders.stockOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    expect((await stock.journalOf(variantId)).map(({ reason }) => reason)).toEqual(['received']);
  });

  it('stops and takes orders without stock again as soon as the product says so', async () => {
    const { productId, variantId } = await stock.productOf('Switched');
    await stock.counted({ variantId, quantity: 0 });
    const allow = async (allowOutOfStockOrders: boolean) => {
      const body = { settings: { allowOutOfStockOrders } };
      const saved = await kit.api().rest('PATCH', `/catalog/products/${productId}`, body);
      expect(saved.status, saved.text).toBe(200);
    };

    await allow(false);
    expect(await buyers.buyerQuote(store(), variantId)).toMatchObject(refusedQuote(variantId));
    await allow(true);
    await expect(buyers.place(store(), variantId, 1)).resolves.toBeDefined();
  });

  it('writes nothing of a batch whose last row cannot be written', async () => {
    const [first, full] = [await stock.productOf('Written first'), await stock.productOf('Full')];
    await stock.counted({ variantId: full.variantId, quantity: 1 });
    await kit
      .api()
      .sql('UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [full.variantId, 2_147_483_647]);
    const before = await stock.writtenIn(business());

    const refused = await stock.batch([
      { variantId: first.variantId, quantity: 3, price: 900 },
      { variantId: full.variantId, quantity: 1 },
    ]);

    expect([refused.status, refused.body['code']]).toEqual([422, 'inventory.total-too-large']);
    expect(await stock.writtenIn(business())).toEqual(before);
  });

  it('makes one item and one location of two first counts at once', async () => {
    const { variantId } = await stock.productOf('Counted twice');

    const answers = await whileCountedElsewhere(variantId, 2, () =>
      Promise.all([stock.batch([{ variantId, quantity: 4 }]), stock.batch([{ variantId, quantity: 3 }])]),
    );

    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    const [items] = await kit
      .api()
      .sql<{ n: number }>('SELECT count(*)::int AS n FROM inventory_item WHERE "variantId" = $1', [variantId]);
    const [locations] = await kit.api().sql<{ n: number }>('SELECT count(*)::int AS n FROM stock_location');
    expect([items?.n, locations?.n]).toEqual([1, 1]);
    expect((await orders.stockOf(variantId)).onHand).toBe(7);
    const notes = (await stock.journalOf(variantId)).map(({ note }) => note);
    expect(notes).toEqual(['Initial inventory creation (batch)', null]);
  });

  it('receives more at a new price and changes a price alone, each keeping the old one', async () => {
    const { variantId } = await stock.productOf('Dearer now');
    const { id } = await stock.counted({ variantId, quantity: 2, price: 900 });

    const more = await stock.add(id, { quantity: 3, price: 1000 });
    const edited = await stock.edit(id, { price: 1100, lowQuantity: 4 });

    expect(more.body).toMatchObject({ onHand: 5, price: 1000 });
    expect(edited.body).toMatchObject({ onHand: 5, price: 1100, lowQuantity: 4 });
    expect((await stock.journalOf(variantId)).slice(1)).toEqual([
      expect.objectContaining({ reason: 'received', quantity: 3, unitCost: 1000, previousUnitCost: 900 }),
      expect.objectContaining({ reason: 'price_change', quantity: 0, unitCost: 1100, previousUnitCost: 1000 }),
    ]);
  });

  it('refuses a pack, names the products in it, and writes nothing of the batch', async () => {
    const [shirt, cap] = [await stock.productOf('Packed shirt'), await stock.productOf('Packed cap')];
    const pack = await stock.productOf('Shirt and cap', { type: 'pack', price: 0 });
    const saved = await kit.api().rest('PUT', `/catalog/packs/${pack.productId}`, {
      packPricingMode: 'components_sum',
      packVariantMode: 'per_component',
      packWeightMode: 'components_sum',
      components: [shirt, cap].map(({ productId }) => ({ productId, quantity: 1 })),
    });
    expect(saved.status, saved.text).toBe(200);
    const before = await stock.writtenIn(business());

    const refused = await stock.batch([
      { variantId: shirt.variantId, quantity: 1 },
      { variantId: pack.variantId, quantity: 1 },
    ]);

    expect([refused.status, refused.body['code']]).toEqual([422, 'inventory.pack-not-counted']);
    expect(refused.body['message']).toContain('Count the products in it');
    const named = (refused.body['products'] as { name: string }[]).map(({ name }) => name);
    expect(named.sort()).toEqual(['Packed cap', 'Packed shirt']);
    expect(await stock.writtenIn(business())).toEqual(before);
  });

  it('stops without a movement or event, and starts again without the time between', async () => {
    const { variantId } = await stock.productOf('Paused');
    const { id } = await stock.counted({ variantId, quantity: 5, price: 900 });

    const stopped = await stock.stop(id);
    const afterwards = await Promise.all([stock.adjust(id, { delta: 1, reason: 'correction' }), stock.stop(id)]);
    await confirmed(variantId, 2);

    expect(stopped.status).toBe(204);
    expect(afterwards.map(({ status }) => status)).toEqual([404, 404]);
    expect(await stock.eventsOf(variantId)).toEqual(['received']);
    expect((await stock.activityOf(variantId)).at(-1)?.action).toBe('inventory.stock.counting-stopped');

    const again: StockItemView = await stock.counted({ variantId, quantity: 9 });
    expect(again).toMatchObject({ id, onHand: 9, allocated: 2, price: 900 });
    expect((await stock.journalOf(variantId)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['received', 5],
      ['stock_count', 9],
    ]);
  });
});
