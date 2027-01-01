import type { Quote } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import {
  ConfigService,
  isGraphQlErrorResult,
  manualFulfillmentHandler,
  type Order,
  OrderService,
  type OrderState,
  type OrderStateTransitionError,
  type RequestContext,
  RequestContextService,
  TransactionalConnection,
  User,
} from '@vendure/core';
import {
  accepted,
  aDraftOf,
  aQuotedDraft,
  type IntakeSuite,
  intakeSuite,
  publicQuoteOf,
  type RestAnswer,
  sql,
  submit,
} from '../../../order-intake/tests/integration/order-intake-http-kit';
import { betweenPricingAndPlacing } from '../../../order-intake/tests/integration/late-change-kit';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import type { OrderOpsAction } from '../../domain/order-moves';
import { ORDER_EVENT_SCHEMA } from '../../infrastructure/order-event-schema';
import { withOrderOpsAction } from '../../infrastructure/vendure/order-ops-action.context';
import { OrderOpsPlugin } from '../../order-ops.plugin';
import { CATALOG_IMPORT_TEST_PLUGIN } from './order-ops-kit';

/** The intake's real server with order-ops registered after it, as the server does (D3406). */
export const orderProcessSuite = (snowflakeWorkerId: number, appEnv: string): IntakeSuite =>
  intakeSuite(snowflakeWorkerId, appEnv, {
    extra: [CATALOG_IMPORT_TEST_PLUGIN, OrderOpsPlugin],
    partitionedSchemas: [ORDER_EVENT_SCHEMA],
  });

/** A placed order: its `cod_order` id and its Vendure order id. */
export interface PlacedOrder {
  readonly codOrderId: string;
  readonly orderId: string;
}

/** Stock of a variant summed over its locations. */
export interface StockRow {
  readonly onHand: number;
  readonly allocated: number;
}

/** Test-only reads and moves over one suite's server. */
export function orderProcessKit(suite: IntakeSuite) {
  const app = (): INestApplication => suite.app;

  const businessOf = (store: StoreFixture): BusinessFixture => {
    const { a, b } = suite.fixtures;
    return b.stores.includes(store) ? b : a;
  };

  const buyerQuote = (store: StoreFixture, variantId: string): Promise<Quote> =>
    publicQuoteOf(app(), businessOf(store), store, aDraftOf({ variantId }));

  const submitAround = async (
    store: StoreFixture,
    variantId: string,
    change: () => Promise<unknown>,
  ): Promise<RestAnswer> => {
    const { draft } = await aQuotedDraft(app(), businessOf(store), store, { variantId });
    betweenPricingAndPlacing(app(), change);
    return submit(app(), store.id, draft);
  };

  /** Places `quantity` of `variantId` in `store` (of business A or B) through `POST /store/orders`, as a buyer does. */
  const place = async (store: StoreFixture, variantId: string, quantity = 1, phone?: string): Promise<PlacedOrder> => {
    const { draft } = await aQuotedDraft(app(), businessOf(store), store, { variantId, quantity, phone });
    const answer = await submit(app(), store.id, draft);
    if (answer.status !== 201) {
      throw new Error(`placement answered ${String(answer.status)}: ${JSON.stringify(answer.body)}`);
    }
    const codOrderId = accepted(answer).id;
    const [row] = await sql<{ orderId: number }>(app(), 'SELECT "orderId" FROM cod_order WHERE id = $1', [codOrderId]);
    return { codOrderId, orderId: String(row?.orderId) };
  };

  /** Moves the order on its store's channel, inside `action` when given. */
  const move = async (
    store: StoreFixture,
    orderId: string,
    state: OrderState,
    action?: OrderOpsAction,
  ): Promise<Order | OrderStateTransitionError> => {
    const ctx = await storeContext(app(), store, 'admin');
    const work = () => app().get(OrderService).transitionToState(ctx, orderId, state);
    return action === undefined ? work() : withOrderOpsAction({ ...action, orderId }, work);
  };

  const superAdminContext = async (): Promise<RequestContext> => {
    const user = await app()
      .get(TransactionalConnection)
      .rawConnection.getRepository(User)
      .findOneOrFail({
        where: { identifier: app().get(ConfigService).authOptions.superadminCredentials.identifier },
        relations: { roles: { channels: true } },
      });
    return app().get(RequestContextService).create({ apiType: 'admin', user });
  };

  const moveAsSuperAdmin = async (orderId: string, state: OrderState) => {
    const answer = await app()
      .get(TransactionalConnection)
      .withTransaction(await superAdminContext(), (ctx) =>
        app().get(OrderService).transitionToState(ctx, orderId, state),
      );
    return isGraphQlErrorResult(answer)
      ? { __typename: answer.__typename }
      : { __typename: 'Order', state: answer.state };
  };

  /** Ships every unit of the order in one manual fulfilment, left `Pending` (Vendure records the sale there). */
  const fulfil = async (store: StoreFixture, orderId: string, inTransaction?: RequestContext): Promise<void> => {
    const ctx = inTransaction ?? (await storeContext(app(), store, 'admin'));
    const { lines } = await orderOf(app(), ctx, orderId);
    const result = await app()
      .get(OrderService)
      .createFulfillment(ctx, {
        lines: lines.map((line) => ({ orderLineId: line.id, quantity: line.quantity })),
        handler: {
          code: manualFulfillmentHandler.code,
          arguments: [
            { name: 'method', value: 'courier' },
            { name: 'trackingCode', value: 'TEST-1' },
          ],
        },
      });
    if (isGraphQlErrorResult(result)) throw new Error(`fulfilment refused: ${result.message}`);
  };

  const stockOf = async (variantId: string): Promise<StockRow> =>
    (
      await sql<StockRow>(
        app(),
        `SELECT COALESCE(sum("stockOnHand"), 0)::int AS "onHand", COALESCE(sum("stockAllocated"), 0)::int AS allocated
         FROM stock_level WHERE "productVariantId" = $1`,
        [variantId],
      )
    )[0] ?? { onHand: 0, allocated: 0 };

  const rowOf = async (codOrderId: string): Promise<Record<string, unknown>> =>
    (await sql<Record<string, unknown>>(app(), 'SELECT * FROM cod_order WHERE id = $1', [codOrderId]))[0] ?? {};

  /** The order's timeline rows, oldest first, as `from>to/actorKind`. */
  const eventsOf = async (codOrderId: string): Promise<string[]> =>
    (
      await sql<{ e: string }>(
        app(),
        `SELECT "from" || '>' || "to" || '/' || "actorKind" AS e FROM order_event WHERE "codOrderId" = $1
         ORDER BY "occurredAt", id`,
        [codOrderId],
      )
    ).map((row) => row.e);

  /** The order's outbox topics, oldest first. */
  const topicsOf = async (codOrderId: string): Promise<string[]> =>
    (
      await sql<{ topic: string }>(
        app(),
        'SELECT topic FROM outbox_event WHERE "aggregateId" = $1 ORDER BY "createdAt", id',
        [codOrderId],
      )
    ).map((row) => row.topic);

  /** The store's status counts beside the `cod_order` rows counted by status: equal when the counter kept up. */
  const countsOf = async (store: StoreFixture) => ({
    counted: await sql<{ status: string; n: number }>(
      app(),
      `SELECT status, "count"::int AS n FROM order_counter WHERE "storeId" = $1 AND "count" > 0 ORDER BY status`,
      [store.id],
    ),
    actual: await sql<{ status: string; n: number }>(
      app(),
      'SELECT status, count(*)::int AS n FROM cod_order WHERE "storeId" = $1 GROUP BY status ORDER BY status',
      [store.id],
    ),
  });

  /** What the order process may write of a business: its rows, counts, timeline and outbox ids (not dispatch state). */
  const businessRowsOf = async (businessId: string) => ({
    orders: await sql(
      app(),
      `SELECT id, status, "statusSince", "cancelSource", "customStatusId" FROM cod_order WHERE "businessId" = $1 ORDER BY id`,
      [businessId],
    ),
    counts: await sql(app(), 'SELECT id, "count" FROM order_counter WHERE "businessId" = $1 ORDER BY id', [businessId]),
    events: await sql(app(), 'SELECT id, "to" FROM order_event WHERE "businessId" = $1 ORDER BY id', [businessId]),
    outbox: await sql(app(), 'SELECT id, topic FROM outbox_event WHERE "businessId" = $1 ORDER BY id', [businessId]),
  });

  return {
    place,
    buyerQuote,
    submitAround,
    move,
    moveAsSuperAdmin,
    fulfil,
    stockOf,
    rowOf,
    eventsOf,
    topicsOf,
    countsOf,
    businessRowsOf,
  };
}
