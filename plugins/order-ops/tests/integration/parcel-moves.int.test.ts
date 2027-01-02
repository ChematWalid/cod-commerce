import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { OrderService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(961, 'test-parcel-moves', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

describe('ORDER_DISPATCH: the moves a parcel makes (P5.S2)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const stock = () => kit.stockOf(kit.variantOf(store()));

  const shippedOrder = async () => {
    const order = await dispatch.confirmed(store(), 2);
    const fulfilmentId = await dispatch.opened(a(), order);
    await dispatch.ship(a(), { ...order, fulfilmentId });
    return { ...order, fulfilmentId, actor: { actorKind: 'carrier' as const } };
  };

  const paymentsAndTopicsOf = async ({ orderId, codOrderId }: { orderId: string; codOrderId: string }) => {
    const payments = await kit
      .http()
      .sql<{ state: string }>(`SELECT state FROM payment WHERE "orderId" = $1`, [orderId]);
    const events = await kit
      .http()
      .sql<{ topic: string }>(`SELECT topic FROM outbox_event WHERE "aggregateId" = $1`, [codOrderId]);
    const outcome = events.map(({ topic }) => topic).filter((t) => t === 'order.delivered' || t === 'order.returned');
    return { payments: payments.map(({ state }) => state), outcome };
  };

  it('delivers a shipped order once and returns it without giving stock back', async () => {
    // Arrange
    const delivered = await shippedOrder();
    const returned = await shippedOrder();
    const sold = await stock();

    // Act
    const results = [
      await dispatch.deliver(a(), delivered),
      await dispatch.deliver(a(), delivered),
      await dispatch.takeBack(a(), returned),
    ];

    // Assert
    expect(results).toEqual(['moved', 'left', 'moved']);
    expect(await kit.rowOf(delivered.codOrderId)).toMatchObject({ status: 'Delivered' });
    expect(await kit.rowOf(returned.codOrderId)).toMatchObject({ status: 'Returned' });
    expect(await stock()).toEqual(sold);
    expect(await paymentsAndTopicsOf(delivered)).toEqual({ payments: ['Settled'], outcome: ['order.delivered'] });
    expect(await paymentsAndTopicsOf(returned)).toEqual({ payments: ['Cancelled'], outcome: ['order.returned'] });
  });

  it.each(['deliver', 'takeBack'] as const)(
    'after "%s", ships the order again with one payment expected, the old one kept, and no stock moved',
    async (end) => {
      const order = await shippedOrder();
      const [expected] = await kit
        .http()
        .sql<{ amount: number }>('SELECT amount FROM payment WHERE "orderId" = $1', [order.orderId]);
      await dispatch[end](a(), order);
      const before = await stock();

      const results = [await dispatch.reopenEnded(a(), order), await dispatch.reopenEnded(a(), order)];

      expect(results).toEqual(['moved', 'left']);
      expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Shipped' });
      expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Shipped' }]);
      expect(await stock()).toEqual(before);
      expect(
        await kit.http().sql('SELECT state, amount FROM payment WHERE "orderId" = $1 ORDER BY id', [order.orderId]),
      ).toEqual([
        { state: 'Cancelled', amount: expected?.amount },
        { state: 'Authorized', amount: expected?.amount },
      ]);
      expect(await dispatch.deliver(a(), order)).toBe('moved');
      expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Delivered' });
      expect((await paymentsAndTopicsOf(order)).payments.sort()).toEqual(['Cancelled', 'Settled']);
    },
  );

  it('is refused to an administrator, who may not take an ended order back', async () => {
    const order = await shippedOrder();
    await dispatch.deliver(a(), order);
    const admin = await dispatch.ownerContext(a());

    const answer = await suite.app.get(OrderService).transitionToState(admin, order.orderId, 'Shipped');

    expect(answer).toMatchObject({ errorCode: 'ORDER_STATE_TRANSITION_ERROR' });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Delivered' });
  });

  it('gives no unit back again for a cancelled order, and keeps one with an admin-delivered fulfilment', async () => {
    // Arrange
    const admin = await dispatch.ownerContext(a());
    const cancelled = await dispatch.confirmed(store(), 2);
    const cancelledFulfilment = await dispatch.opened(a(), cancelled);
    await suite.app.get(OrderService).transitionFulfillmentToState(admin, cancelledFulfilment, 'Cancelled');
    await suite.app.get(OrderService).cancelOrder(admin, { orderId: cancelled.orderId });
    const byHand = await dispatch.confirmed(store(), 2);
    const byHandFulfilment = await dispatch.opened(a(), byHand);
    await suite.app.get(OrderService).transitionFulfillmentToState(admin, byHandFulfilment, 'Delivered');
    const actor = { actorKind: 'carrier' as const };
    const before = await stock();

    // Act
    const left = await dispatch.undispatch(a(), { ...cancelled, fulfilmentId: cancelledFulfilment, actor });
    const afterCancelled = await stock();
    const moved = await dispatch.undispatch(a(), { ...byHand, fulfilmentId: byHandFulfilment, actor });

    // Assert
    expect([left, moved]).toEqual(['left', 'moved']);
    expect(afterCancelled).toEqual(before);
    expect(await kit.rowOf(cancelled.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.rowOf(byHand.codOrderId)).toMatchObject({ status: 'Confirmed' });
    expect(await dispatch.allocatedUnits(byHand.orderId)).toBe(2);
  });

  it('returns an order left Confirmed by a fulfilment an admin marked delivered, giving no stock back', async () => {
    const confirmed = await dispatch.confirmed(store(), 2);
    const fulfilmentId = await dispatch.opened(a(), confirmed);
    await dispatch.byHand(a(), fulfilmentId, 'Delivered');
    const order = { ...confirmed, fulfilmentId, actor: { actorKind: 'carrier' as const } };
    const before = { row: await kit.rowOf(order.codOrderId), stock: await stock() };

    const result = await dispatch.takeBack(a(), order);

    expect(before.row).toMatchObject({ status: 'Confirmed' });
    expect(result).toBe('moved');
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Returned' });
    expect(await stock()).toEqual(before.stock);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Shipped' }]);
    expect(await paymentsAndTopicsOf(order)).toEqual({ payments: ['Cancelled'], outcome: ['order.returned'] });
  });

  it('puts an undispatched order back to Confirmed with its units held once', async () => {
    // Arrange
    const unplaced = await stock();
    const move = await shippedOrder();

    // Act
    const first = await dispatch.undispatch(a(), move);
    const held = await stock();
    await dispatch.undispatch(a(), move);

    // Assert
    expect(first).toBe('moved');
    expect(await kit.rowOf(move.codOrderId)).toMatchObject({ status: 'Confirmed' });
    expect(await dispatch.allocatedUnits(move.orderId)).toBe(2);
    expect(await stock()).toEqual(held);
    await kit.move(store(), move.orderId, 'Cancelled');
    expect(await stock()).toEqual(unplaced);
  });

  it('delivers and settles when an admin already marked the fulfilment delivered', async () => {
    // Arrange
    const order = await shippedOrder();
    await dispatch.byHand(a(), order.fulfilmentId, 'Delivered');

    // Act
    const result = await dispatch.deliver(a(), order);

    // Assert
    expect(result).toBe('left');
    expect(await paymentsAndTopicsOf(order)).toEqual({ payments: ['Settled'], outcome: ['order.delivered'] });
  });

  it('leaves an order whose fulfilment was cancelled as it is, with its units held, whatever the carrier reports', async () => {
    // Arrange
    const before = await stock();
    const delivered = await shippedOrder();
    const returned = await shippedOrder();
    await dispatch.byHand(a(), delivered.fulfilmentId, 'Cancelled');
    await dispatch.byHand(a(), returned.fulfilmentId, 'Cancelled');

    // Act
    const results = [await dispatch.deliver(a(), delivered), await dispatch.takeBack(a(), returned)];

    // Assert
    expect(results).toEqual(['left', 'left']);
    expect((await stock()).allocated).toBe(before.allocated + 4);
  });
});
