import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(463);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const back = returnStockKit(suite, dispatching, kit);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const { ownOrdersOf } = foundOrderKit(dispatching, kit, doubts);

const SHIPPED = { onHand: 3, allocated: 0 };

describe('a found parcel whose order was marked as shipped by hand', { timeout: TEST_TIMEOUT_MS }, () => {
  const followedAgain = async (title: string) => {
    const lost = await doubts.inDoubt(title);
    await kit.moveFulfilment(lost.order, 'Shipped');
    await kit.consume(lost.order);
    const before = await kit.levelOf(lost.variantId);
    await doubts.takeOver();
    await kit.consume(lost.order);
    return { ...lost, before };
  };

  it('is followed again by that order: its number, no new order, no stock moved, and the history says so', async () => {
    const { order, parcelId, variantId, numberAtCarrier, before } = await followedAgain('By hand');

    const events = await kit.sql<{ payload: unknown }>(
      `SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'edit'`,
      [order.codOrderId],
    );

    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingNumber: numberAtCarrier });
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched', ownOrderId: null });
    expect(await ownOrdersOf(order)).toEqual([]);
    expect([before, await kit.levelOf(variantId)]).toEqual([SHIPPED, SHIPPED]);
    expect(events).toEqual([{ payload: { changedFields: ['parcelFollowedAfterHand'] } }]);
    await kit.expectBooksToAgree(variantId);
  });

  it('comes back, and its units return to the shelf once', async () => {
    const atStart = await back.atCarrier();
    const { order, parcelId, variantId } = await followedAgain('By hand, returned');

    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, 'returned');
      await kit.consume(order);
    }
    await back.cameBack(order, 2, { arrived: 2 });
    await kit.consume(order);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    expect(await back.atCarrier()).toBe(atStart);
    await kit.expectBooksToAgree(variantId);
  });

  it('is delivered, and its cash comes in once', async () => {
    const { order, parcelId, variantId } = await followedAgain('By hand, delivered');

    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, 'delivered');
      await kit.consume(order);
    }

    const { payments, total } = await orders.vendureOf(order.orderId);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Delivered' });
    expect(payments).toEqual([{ amount: total, state: 'Settled' }]);
    await kit.expectBooksToAgree(variantId);
  });
});
