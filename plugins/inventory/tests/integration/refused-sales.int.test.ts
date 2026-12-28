import { isGraphQlErrorResult, manualFulfillmentHandler, OrderService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1020);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);

const oneUnitSentByHand = async ({ orderId }: ConfirmedOrder): Promise<void> => {
  const admin = await storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');
  const { lines } = await orderOf(suite.app, admin, orderId);
  const made = await suite.app.get(OrderService).createFulfillment(admin, {
    lines: lines.map(({ id }) => ({ orderLineId: id, quantity: 1 })),
    handler: { code: manualFulfillmentHandler.code, arguments: [{ name: 'method', value: 'by hand' }] },
  });
  if (isGraphQlErrorResult(made)) throw new Error(made.message);
};

describe('a sale that is refused', { timeout: TEST_TIMEOUT_MS }, () => {
  it('when it cannot be recorded, before the carrier is called', async () => {
    const { variantId } = await kit.counted('Unrecorded');
    const order = await kit.ordered(variantId);
    const asked = fakes.finds.creates.length;
    await kit.sql('ALTER TABLE goods_move ADD CONSTRAINT refuse_all CHECK (units > 1000) NOT VALID');

    try {
      await expect(kit.handed(order)).rejects.toMatchObject({ driverError: { constraint: 'refuse_all' } });
    } finally {
      await kit.sql('ALTER TABLE goods_move DROP CONSTRAINT refuse_all');
    }

    expect(fakes.finds.creates).toHaveLength(asked);
    expect(await kit.movesOf(order)).toEqual([]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it('when part of the order already left at another buy price', async () => {
    const { variantId, itemId } = await kit.counted('Sent in parts');
    const order = await kit.ordered(variantId, 3);
    await oneUnitSentByHand(order);
    await oneUnitSentByHand(order);
    await stock.edit(itemId, { price: 1_000 });

    await expect(oneUnitSentByHand(order)).rejects.toMatchObject({ code: 'inventory.sold-on-other-terms' });

    const sold = { units: 1, isCounted: true, unitCost: 900 };
    expect(await kit.movesOf(order)).toEqual([sold, sold]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 1 });
  });

  it('when part of the order left before the product was counted', async () => {
    const variantId = await kit.aProduct('Counted between two parts');
    const order = await kit.ordered(variantId, 2);
    await oneUnitSentByHand(order);
    await kit.moveFulfilment(order, 'Shipped');
    await stock.counted({ variantId, quantity: 5, price: 900 });

    await expect(oneUnitSentByHand(order)).rejects.toMatchObject({ code: 'inventory.sold-on-other-terms' });

    expect(await kit.movesOf(order)).toEqual([{ units: 1, isCounted: false, unitCost: null }]);
    expect((await kit.levelOf(variantId)).onHand).toBe(5);
  });
});
