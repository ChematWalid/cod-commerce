import { CodOrderDispatchReader, type CodOrderForDispatch, heldUnitsOfLines } from '@cod/plugin-order-intake';
import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import {
  OrderLine,
  type RequestContext,
  RequestContextService,
  TransactionalConnection,
  UserService,
  OrderService,
} from '@vendure/core';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import {
  type DispatchOpening,
  type DispatchOrder,
  ORDER_DISPATCH,
  type OrderDispatchPort,
  type ParcelMove,
} from '../../application/dispatch/order-dispatch.port';
import type { orderEditKit } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';

export const ORDER_ROW = 'FROM "order" "o"';

/** One row of Vendure's stock ledger for an order line. */
export interface StockMovementRow {
  readonly type: string;
  readonly quantity: number;
}

/** The dispatch port over the edit kit's server, called as a worker does: no request, no user, on no store's channel. */
export function orderDispatchKit(suite: IntakeSuite, kit: ReturnType<typeof orderEditKit>) {
  const port = () => suite.app.get<OrderDispatchPort>(ORDER_DISPATCH);

  /** Runs `work` in one transaction of `business`, as a worker or as `ctx`'s caller. */
  const inTransaction = async <T>(
    business: BusinessFixture,
    work: (scope: TenantScope) => Promise<T>,
    ctx?: RequestContext,
  ): Promise<T> => {
    const caller = ctx ?? (await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
    const businessId = toBusinessId(business.businessId);
    return suite.app
      .get(TenantTransaction)
      .run(caller, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  };

  /** The request context of the business's signed-in owner. */
  const ownerContext = async (business: BusinessFixture): Promise<RequestContext> => {
    const contexts = suite.app.get(RequestContextService);
    const user = await suite.app
      .get(UserService)
      .getUserByEmailAddress(await contexts.create({ apiType: 'admin' }), business.owner.email, 'administrator');
    if (user === undefined) throw new Error('the owner has no user');
    return contexts.create({ apiType: 'admin', user });
  };

  const open = (business: BusinessFixture, order: DispatchOrder, ctx?: RequestContext): Promise<DispatchOpening> =>
    inTransaction(business, (scope) => port().open(scope, order), ctx);

  const openPaused = (business: BusinessFixture, order: DispatchOrder, beforeCommit: () => Promise<void>) =>
    inTransaction(business, async (scope) => {
      const opening = await port().open(scope, order);
      await beforeCommit();
      return opening;
    });

  /** Opens and answers the fulfilment id. @throws Error when the order is refused. */
  const opened = async (business: BusinessFixture, order: DispatchOrder, ctx?: RequestContext): Promise<string> => {
    const opening = await open(business, order, ctx);
    if (opening.kind !== 'opened') throw new Error(`refused: ${opening.reason}`);
    return opening.fulfilmentId;
  };

  const ship = (
    business: BusinessFixture,
    order: DispatchOrder & { readonly fulfilmentId: string },
    ctx?: RequestContext,
  ): Promise<void> =>
    inTransaction(business, (scope) => port().ship(scope, { ...order, trackingNumber: 'TRK-1' }), ctx);

  const release = (
    business: BusinessFixture,
    order: DispatchOrder & { readonly fulfilmentId: string },
  ): Promise<void> => inTransaction(business, (scope) => port().release(scope, order));

  const deliver = (business: BusinessFixture, move: ParcelMove) =>
    inTransaction(business, (scope) => port().deliver(scope, move));
  const takeBack = (business: BusinessFixture, move: ParcelMove) =>
    inTransaction(business, (scope) => port().takeBack(scope, move));
  const reopenEnded = (business: BusinessFixture, move: ParcelMove) =>
    inTransaction(business, (scope) => port().reopenEnded(scope, move));
  const undispatch = (business: BusinessFixture, move: ParcelMove) =>
    inTransaction(business, (scope) => port().undispatch(scope, move));

  /** What carriers read of `order` to dispatch it. */
  const buyerFactsOf = (business: BusinessFixture, order: DispatchOrder): Promise<readonly CodOrderForDispatch[]> =>
    inTransaction(business, (scope) =>
      suite.app.get(CodOrderDispatchReader).findForDispatch(scope, [order.storeId], [order.codOrderId]),
    );

  /** A placed order of `store` moved to Confirmed; what the port takes, with its Vendure id. */
  const confirmed = async (store: StoreFixture, quantity = 1): Promise<PlacedOrder & DispatchOrder> => {
    const order = await kit.place(store, quantity);
    await kit.move(store, order.orderId, 'Confirmed');
    return { ...order, storeId: store.id };
  };

  /** The Vendure order's fulfilments, oldest first, with the units each holds. */
  const fulfilmentsOf = (orderId: string) =>
    kit.http().sql<{ id: string; state: string; trackingCode: string; units: number }>(
      `SELECT f.id::text AS id, f.state, f."trackingCode",
         (SELECT sum(l.quantity)::int FROM order_line_reference l WHERE l."fulfillmentId" = f.id) AS units
       FROM fulfillment f JOIN order_fulfillments_fulfillment o ON o."fulfillmentId" = f.id
       WHERE o."orderId" = $1 ORDER BY f.id`,
      [orderId],
    );

  /** Vendure's stock ledger of the order, oldest first. */
  const movementsOf = (orderId: string): Promise<StockMovementRow[]> =>
    kit.http().sql<StockMovementRow>(
      `SELECT m.type::text AS type, m.quantity FROM stock_movement m JOIN order_line l ON l.id = m."orderLineId"
       WHERE l."orderId" = $1 ORDER BY m.id`,
      [orderId],
    );

  /** What an edit takes as the units the order's lines hold allocated. */
  const allocatedUnits = async (orderId: string): Promise<number> => {
    const connection = suite.app.get(TransactionalConnection);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const lines = await connection.getRepository(ctx, OrderLine).find({ where: { order: { id: orderId } } });
    const held = await heldUnitsOfLines(
      connection,
      ctx,
      lines.map(({ id }) => id),
    );
    return [...held.values()].reduce((sum, units) => sum + units, 0);
  };

  /** A fulfilment moved as an admin moves it in Vendure's own screens, past our use cases. */
  const byHand = async (
    business: BusinessFixture,
    fulfilmentId: string,
    to: 'Delivered' | 'Cancelled',
  ): Promise<void> => {
    const ctx = await ownerContext(business);
    await suite.app.get(OrderService).transitionFulfillmentToState(ctx, fulfilmentId, to);
  };

  return {
    inTransaction,
    byHand,
    ownerContext,
    buyerFactsOf,
    open,
    openPaused,
    opened,
    ship,
    release,
    deliver,
    takeBack,
    undispatch,
    reopenEnded,
    confirmed,
    fulfilmentsOf,
    movementsOf,
    allocatedUnits,
  };
}
