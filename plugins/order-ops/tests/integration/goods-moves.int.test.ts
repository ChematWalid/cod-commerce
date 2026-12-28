import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { OrderService, TransactionalConnection } from '@vendure/core';
import gql from 'graphql-tag';
import { describe, expect, it } from 'vitest';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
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
    ['shipped', ['Shipped', 'Cancelled']],
    ['delivered straight away, its order still open', ['Delivered', 'Cancelled']],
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

describe('units on a live fulfilment (D6120)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  const factsOf = async ({ orderId, codOrderId }: { orderId: string; codOrderId: string }) => ({
    order: await kit.vendureOf(orderId),
    row: await kit.rowOf(codOrderId),
    movements: await dispatch.movementsOf(orderId),
    stock: await kit.stockOf(kit.variantOf(store())),
    fulfilments: await dispatch.fulfilmentsOf(orderId),
  });

  const lineIdOf = async (orderId: string): Promise<string> => {
    const { lines } = await orderOf(suite.app, await storeContext(suite.app, store(), 'admin'), orderId);
    return String(lines[0]?.id);
  };

  const cancelInVendure = async (orderId: string, lines?: { orderLineId: string; quantity: number }[]) => {
    const { adminClient } = suite.environment;
    await adminClient.asSuperAdmin();
    return adminClient.query<{ cancelOrder: { state?: string } }>(
      gql`
        mutation CancelInVendure($input: CancelOrderInput!) {
          cancelOrder(input: $input) {
            ... on Order {
              state
            }
          }
        }
      `,
      { input: { orderId, ...(lines === undefined ? {} : { lines }) } },
    );
  };

  it.each([
    ['open', []],
    ['shipped', ['Shipped']],
    ['delivered', ['Shipped', 'Delivered']],
  ] as const)("stay sold when Vendure's admin cancels the order, its fulfilment %s", async (_case, states) => {
    const order = await openedIn(a(), store());
    for (const state of states) await moveInVendure(store(), order.fulfilmentId, state);
    const before = await factsOf(order);

    const cancelling = cancelInVendure(order.orderId);

    await expect(cancelling).rejects.toThrow(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
    expect(await factsOf(order)).toEqual(before);
  });

  it("stay sold when Vendure's admin cancels only some of them", async () => {
    const order = await openedIn(a(), store());
    await dispatch.ship(a(), order);
    const before = await factsOf(order);
    const lines = [{ orderLineId: await lineIdOf(order.orderId), quantity: 1 }];

    const cancelling = cancelInVendure(order.orderId, lines);

    await expect(cancelling).rejects.toThrow(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
    expect(await factsOf(order)).toEqual(before);
  });

  it("stay sold when Vendure's own modification lowers the line, which it refuses for a placed order", async () => {
    const order = await openedIn(a(), store());
    await dispatch.ship(a(), order);
    const before = await factsOf(order);
    const adjustOrderLines = [{ orderLineId: await lineIdOf(order.orderId), quantity: 1 }];
    const admin = await storeContext(suite.app, store(), 'admin');

    const answer = await suite.app
      .get(OrderService)
      .modifyOrder(admin, { orderId: order.orderId, dryRun: false, adjustOrderLines });

    expect(answer).toMatchObject({ errorCode: 'ORDER_MODIFICATION_STATE_ERROR' });
    expect(await factsOf(order)).toEqual(before);
  });

  const cancelFulfilmentInVendure = async (id: string, languageCode: 'en' | 'ar') => {
    const { adminClient } = suite.environment;
    await adminClient.asSuperAdmin();
    const { transitionFulfillmentToState } = await adminClient.query<{
      transitionFulfillmentToState: { errorCode?: string; transitionError?: string };
    }>(
      gql`
        mutation CancelFulfilmentInVendure($id: ID!) {
          transitionFulfillmentToState(id: $id, state: "Cancelled") {
            ... on FulfillmentStateTransitionError {
              errorCode
              transitionError
            }
          }
        }
      `,
      { id },
      { languageCode },
    );
    return transitionFulfillmentToState;
  };
  type Sent = Awaited<ReturnType<typeof openedIn>>;

  it.each<[string, (order: Sent) => Promise<unknown>, string]>([
    ['were delivered', (order) => dispatch.deliver(a(), { ...order, actor }), 'Delivered'],
    ['came back', (order) => dispatch.takeBack(a(), { ...order, actor }), 'Returned'],
    [
      'came back while the order never followed',
      ({ codOrderId }) => kit.http().sql('UPDATE cod_order SET "returnedAt" = now() WHERE id = $1', [codOrderId]),
      'Shipped',
    ],
  ])('stay sold when their fulfilment is cancelled after they %s', async (_case, arrive, status) => {
    const order = await openedIn(a(), store());
    await dispatch.ship(a(), order);
    await arrive(order);
    const before = await factsOf(order);

    const answers = [
      await cancelFulfilmentInVendure(order.fulfilmentId, 'en'),
      await cancelFulfilmentInVendure(order.fulfilmentId, 'ar'),
    ];

    const errorCode = 'FULFILLMENT_STATE_TRANSITION_ERROR';
    expect(answers).toEqual([
      { errorCode, transitionError: en['order-ops']['goods-arrived'] },
      { errorCode, transitionError: ar['order-ops']['goods-arrived'] },
    ]);
    expect(before.row).toMatchObject({ status });
    expect(await factsOf(order)).toEqual(before);
    expect(await directionsOf(order.codOrderId)).toEqual(['left']);
  });

  it("come back once when Vendure's admin cancels the fulfilment first, then the order", async () => {
    const unplaced = await kit.stockOf(kit.variantOf(store()));
    const order = await openedIn(a(), store());
    await moveInVendure(store(), order.fulfilmentId, 'Cancelled');

    const { cancelOrder } = await cancelInVendure(order.orderId);

    expect(cancelOrder.state).toBe('Cancelled');
    expect(await kit.stockOf(kit.variantOf(store()))).toEqual(unplaced);
  });
});
