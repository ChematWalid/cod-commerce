import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { isGraphQlErrorResult, manualFulfillmentHandler, OrderService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(952, 'test-order-dispatch-by-hand', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

/** A platform admin works on Vendure's own screens, past our actions, while a dispatch runs (P5.S1). */
describe('ORDER_DISPATCH beside a fulfilment made by hand', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  /** Puts `quantity` units of the order's one line on a pending fulfilment. */
  const fulfilByHand = async (orderId: string, quantity: number): Promise<void> => {
    const ctx = await storeContext(suite.app, store(), 'admin');
    const { lines } = await orderOf(suite.app, ctx, orderId);
    const result = await suite.app.get(OrderService).createFulfillment(ctx, {
      lines: lines.map((line) => ({ orderLineId: line.id, quantity })),
      handler: { code: manualFulfillmentHandler.code, arguments: [{ name: 'method', value: 'by hand' }] },
    });
    if (isGraphQlErrorResult(result)) throw new Error(result.message);
  };

  it('refuses an order some of whose units are on one, so it never ships half', async () => {
    // Arrange
    const order = await dispatch.confirmed(store(), 2);
    await fulfilByHand(order.orderId, 1);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(opening).toEqual({ kind: 'refused', reason: 'partlyFulfilled' });
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Pending', units: 1 }]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
  });

  it('refuses an order whose units are split over two', async () => {
    // Arrange
    const order = await dispatch.confirmed(store(), 2);
    await fulfilByHand(order.orderId, 1);
    await fulfilByHand(order.orderId, 1);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(opening).toEqual({ kind: 'refused', reason: 'partlyFulfilled' });
  });

  it('refuses an order already delivered by hand, which Vendure leaves Confirmed', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const fulfilmentId = await dispatch.opened(a(), order);
    const ctx = await storeContext(suite.app, store(), 'admin');
    await suite.app.get(OrderService).transitionFulfillmentToState(ctx, fulfilmentId, 'Delivered');

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Delivered' }]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
    expect(opening).toEqual({ kind: 'refused', reason: 'partlyFulfilled' });
  });

  it('takes one that holds every unit', async () => {
    // Arrange
    const order = await dispatch.confirmed(store(), 2);
    await fulfilByHand(order.orderId, 2);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(opening.kind).toBe('opened');
    expect(await dispatch.fulfilmentsOf(order.orderId)).toHaveLength(1);
  });

  it('gives a fulfilment already shipped its tracking number, and moves nothing', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const fulfilmentId = await dispatch.opened(a(), order);
    const ctx = await storeContext(suite.app, store(), 'admin');
    await suite.app.get(OrderService).transitionFulfillmentToState(ctx, fulfilmentId, 'Shipped');
    const events = await kit.eventsOf(order.codOrderId);

    // Act
    await dispatch.ship(a(), { ...order, fulfilmentId });

    // Assert
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Shipped', trackingCode: 'TRK-1' }]);
    expect(await kit.eventsOf(order.codOrderId)).toEqual(events);
  });

  /** An order whose open fulfilment an admin moved through `states`; a cancelled one's order is cancelled after it. */
  const movedByHand = async (...states: ('Shipped' | 'Delivered' | 'Cancelled')[]) => {
    const order = await dispatch.confirmed(store());
    const fulfilmentId = await dispatch.opened(a(), order);
    const ctx = await storeContext(suite.app, store(), 'admin');
    const orders = suite.app.get(OrderService);
    for (const state of states) await orders.transitionFulfillmentToState(ctx, fulfilmentId, state);
    if (states.includes('Cancelled')) await orders.cancelOrder(ctx, { orderId: order.orderId });
    const before = { events: await kit.eventsOf(order.codOrderId), stock: await kit.stockOf(kit.variantOf(store())) };
    return { opened: { ...order, fulfilmentId }, before };
  };

  it.each([
    ['Delivered', ['Shipped', 'Delivered']],
    ['Cancelled', ['Cancelled']],
  ] as const)('gives a %s fulfilment its tracking number, and neither ships nor releases it', async (state, states) => {
    // Arrange
    const { opened, before } = await movedByHand(...states);

    // Act
    await dispatch.ship(a(), opened);
    await dispatch.release(a(), opened);

    // Assert
    expect(await dispatch.fulfilmentsOf(opened.orderId)).toMatchObject([{ state, trackingCode: 'TRK-1' }]);
    expect(await kit.rowOf(opened.codOrderId)).toMatchObject({ status: state });
    expect(await kit.eventsOf(opened.codOrderId)).toEqual(before.events);
    expect(await kit.stockOf(kit.variantOf(store()))).toEqual(before.stock);
  });
});
