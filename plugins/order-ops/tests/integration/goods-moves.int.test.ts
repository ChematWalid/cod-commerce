import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { OrderService, TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(957, 'test-goods-moves', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);
const actor = { actorKind: 'staff' as const };

interface ToldMove {
  readonly businessId: string;
  readonly payload: Record<string, unknown>;
}

const toldOf = (codOrderId: string): Promise<ToldMove[]> =>
  kit.http().sql<ToldMove>(
    `SELECT "businessId"::text AS "businessId", payload FROM outbox_event
     WHERE topic = 'order.fulfilment_changed' AND "aggregateId" = $1 ORDER BY "createdAt", id`,
    [codOrderId],
  );
const directionsOf = async (codOrderId: string) => (await toldOf(codOrderId)).map(({ payload }) => payload['to']);

const openedIn = async (business: BusinessFixture, store: StoreFixture) => {
  const order = await dispatch.confirmed(store, 2);
  return { ...order, fulfilmentId: await dispatch.opened(business, order) };
};
const moveInVendure = async (
  store: StoreFixture,
  fulfilmentId: string,
  to: 'Shipped' | 'Delivered' | 'Cancelled',
): Promise<void> => {
  const ctx = await storeContext(suite.app, store, 'admin');
  const moved = await suite.app.get(OrderService).transitionFulfillmentToState(ctx, fulfilmentId, to);
  expect(moved).toMatchObject({ state: to });
};

describe('order.fulfilment_changed (D6120)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  it('tells "left" when a dispatch ships and "back" when it is undispatched', async () => {
    const order = await openedIn(a(), store());
    const whileOpen = await directionsOf(order.codOrderId);

    await dispatch.ship(a(), order);
    await dispatch.undispatch(a(), { ...order, actor });

    const { orderId, codOrderId, fulfilmentId } = order;
    const ids = { orderId, codOrderId, fulfilmentId, storeId: store().id };
    expect(whileOpen).toEqual([]);
    expect((await toldOf(codOrderId)).map(({ payload }) => payload)).toMatchObject([
      { ...ids, to: 'left' },
      { ...ids, to: 'back' },
    ]);
  });

  it('tells nothing of a dispatch the carrier refused', async () => {
    const order = await openedIn(a(), store());

    await dispatch.release(a(), order);

    expect(await directionsOf(order.codOrderId)).toEqual([]);
  });

  it.each([
    ['shipped, delivered', ['Shipped', 'Delivered', 'Cancelled']],
    ['delivered straight away', ['Delivered', 'Cancelled']],
  ] as const)("tells one of each for a fulfilment %s then cancelled in Vendure's admin", async (_case, states) => {
    const order = await openedIn(a(), store());

    for (const state of states) await moveInVendure(store(), order.fulfilmentId, state);

    expect(await directionsOf(order.codOrderId)).toEqual(['left', 'back']);
  });

  it('is written in the transaction of the move', async () => {
    const order = await openedIn(a(), store());
    const outer = await storeContext(suite.app, store(), 'admin');
    let toldInside = 0;

    const moving = suite.app.get(TransactionalConnection).withTransaction(outer, async (ctx) => {
      await suite.app.get(OrderService).transitionFulfillmentToState(ctx, order.fulfilmentId, 'Shipped');
      toldInside = (await directionsOf(order.codOrderId)).length;
      throw new Error('rolled back');
    });

    await expect(moving).rejects.toThrow('rolled back');
    expect(toldInside).toBe(0);
    expect(await directionsOf(order.codOrderId)).toEqual([]);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Pending' }]);
  });

  it("tells business B's move in B's scope and nothing in A's", async () => {
    const { b } = suite.fixtures;
    const orderA = await openedIn(a(), store());
    const orderB = await openedIn(b, b.stores[0]);
    const before = await kit.businessRowsOf(a().businessId);

    await dispatch.ship(b, orderB);

    expect(await toldOf(orderB.codOrderId)).toMatchObject([
      { businessId: b.businessId, payload: { storeId: b.stores[0].id, to: 'left' } },
    ]);
    expect(await toldOf(orderA.codOrderId)).toEqual([]);
    expect(await kit.businessRowsOf(a().businessId)).toEqual(before);
  });
});
