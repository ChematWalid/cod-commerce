import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterEach, beforeAll, expect, vi } from 'vitest';
import type { CreateScript } from '../../../carriers/tests/fixtures/dispatching-carrier';
import {
  type ConfirmedOrder,
  type dispatchKit,
  dispatchSuite,
  fakes,
} from '../../../carriers/tests/integration/dispatch-kit';
import { untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { orderDispatchKit } from '../../../order-ops/tests/integration/order-dispatch-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { trackingActionsKit } from '../../../tracking/tests/integration/parcel-actions-kit';
import { STOCK_EVENT_TOPICS } from '../../domain/constants';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  InventoryTotalsReader,
  MOVEMENT_PLACES_ADD_UP_SQL,
  OrderCostsReader,
  STORE_FIRST_LOCATION_SQL,
} from '../../index';
import { INVENTORY_ORDERS_CONSUMER, OrderEventsConsumer } from '../../infrastructure/order-events.consumer';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

export type StockTopic = (typeof STOCK_EVENT_TOPICS)[number];
const ANY_STATEMENT = '';

export const orderStockSuite = (snowflakeWorkerId: number): IntakeSuite =>
  dispatchSuite(snowflakeWorkerId, {
    after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin],
    partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA],
    statementsBeforeStores: [...STORE_FIRST_LOCATION_SQL, ...MOVEMENT_PLACES_ADD_UP_SQL],
  });

export function orderStockKit(
  suite: IntakeSuite,
  kit: ReturnType<typeof dispatchKit>,
  orders: ReturnType<typeof orderEditKit>,
) {
  const { a, b, storeOf, inTransaction } = stockKit(suite, kit);
  const stock = stockApiKit(kit);
  const port = orderDispatchKit(suite, orders);
  const buyers = orderProcessKit(suite);
  const tracking = trackingActionsKit(suite, kit);
  const sql = <T>(statement: string, parameters: unknown[] = []) => kit.api().sql<T>(statement, parameters);
  let handle: OrderEventsConsumer['handle'];
  let accountId = '';
  let deliveries = 0;

  beforeAll(async () => {
    const consumer = suite.app.get(OrderEventsConsumer);
    handle = consumer.handle.bind(consumer);
    vi.spyOn(consumer, 'handle').mockResolvedValue();
    accountId = await kit.account('finds');
    await stock.asOwnerOf(a());
  });
  afterEach(() => {
    fakes.finds.script.length = 0;
  });

  const aProduct = async (title: string): Promise<string> => (await stock.productOf(title)).variantId;
  const counted = async (title: string, { price = 900 }: { price?: number | null } = {}) => {
    const variantId = await aProduct(title);
    const row = { variantId, quantity: 5, ...(price === null ? {} : { price }) };
    const { id: itemId } = await stock.counted(row);
    return { variantId, itemId };
  };

  const whileArchived = async ({ id }: StoreFixture, work: () => Promise<void>): Promise<void> => {
    const [store] = await sql<{ status: string }>('SELECT status FROM store WHERE id = $1', [id]);
    await sql(`UPDATE store SET status = 'archived' WHERE id = $1`, [id]);
    try {
      await work();
    } finally {
      await sql('UPDATE store SET status = $2 WHERE id = $1', [id, store?.status]);
    }
  };

  const sellWhenOut = async (variantId: string, allowOutOfStockOrders: boolean): Promise<void> => {
    const [row] = await sql<{ productId: string }>(
      'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
      [variantId],
    );
    const body = { settings: { allowOutOfStockOrders } };
    const saved = await kit.api().rest('PATCH', `/catalog/products/${row?.productId ?? ''}`, body);
    expect(saved.status, saved.text).toBe(200);
  };

  const ordered = async (variantId: string, quantity = 2, business = a(), phone?: string): Promise<ConfirmedOrder> => {
    const store = storeOf(business);
    const order = await buyers.place(store, variantId, quantity, phone);
    await buyers.move(store, order.orderId, 'Confirmed');
    return { ...order, storeId: store.id };
  };

  const handed = async (order: ConfirmedOrder, ...script: CreateScript[]): Promise<string> => {
    const parcelId = await kit.parcel(order, accountId);
    fakes.finds.script.push(...script);
    await kit.run(parcelId);
    return parcelId;
  };

  const editedAndUnconfirmed = async ({ codOrderId, orderId }: ConfirmedOrder, variantId: string): Promise<void> => {
    const body = await orders.bodyOf(codOrderId, [{ variantId, quantity: 2 }]);
    const { answer } = await orders.editAtPreview(codOrderId, body);
    expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
    await buyers.move(storeOf(a()), orderId, 'Pending');
  };

  const undispatchAsked = async ({ codOrderId }: ConfirmedOrder): Promise<void> => {
    const { results } = await tracking.asked('undispatch', codOrderId);
    expect(results).toEqual([{ id: codOrderId, status: 'open' }]);
  };
  const undispatched = async (order: ConfirmedOrder, parcelId: string): Promise<void> => {
    await undispatchAsked(order);
    await tracking.run(parcelId);
  };

  const deliver = (topic: StockTopic, payload: OutboxDelivery['payload'], business: BusinessFixture = a()) => {
    const outboxId = String((deliveries += 1));
    const delivery: OutboxDelivery = {
      outboxId,
      createdAt: new Date().toISOString(),
      businessId: business.businessId,
      storeId: null,
      topic,
      aggregateId: null,
      payload,
      consumer: INVENTORY_ORDERS_CONSUMER,
      idempotencyKey: `${outboxId}:${INVENTORY_ORDERS_CONSUMER}`,
      attempt: 1,
    };
    return inTransaction(business, (scope) => handle(delivery, scope));
  };

  const publishedOf = ({ codOrderId }: ConfirmedOrder) =>
    sql<{ topic: StockTopic; payload: OutboxDelivery['payload'] }>(
      `SELECT topic, payload FROM outbox_event WHERE "aggregateId" = $1 AND topic = ANY($2) ORDER BY "createdAt", id`,
      [codOrderId, [...STOCK_EVENT_TOPICS]],
    );

  const consume = async (order: ConfirmedOrder, business?: BusinessFixture): Promise<StockTopic[]> => {
    const events = await publishedOf(order);
    for (const { topic, payload } of events) await deliver(topic, payload, business);
    return events.map(({ topic }) => topic);
  };

  const movesOf = ({ codOrderId }: ConfirmedOrder) =>
    sql<{ units: number; isCounted: boolean; unitCost: number | null }>(
      'SELECT units, "isCounted", "unitCost" FROM goods_move WHERE "codOrderId" = $1 ORDER BY "movementId"',
      [codOrderId],
    );
  const goodsOutOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await sql<Record<string, unknown>>('SELECT * FROM goods_out WHERE "codOrderId" = $1', [codOrderId]))[0];
  const historyOf = ({ codOrderId }: ConfirmedOrder) =>
    sql<{ reason: string; direction: string; quantity: number; unitCost: number | null; parcelId: string | null }>(
      `SELECT reason, direction, quantity, "unitCost", "parcelId"::text AS "parcelId" FROM inventory_movement
       WHERE "codOrderId" = $1 ORDER BY "recordedAt", id`,
      [codOrderId],
    );

  const costsOf = async (order: ConfirmedOrder, business: BusinessFixture = a()) =>
    suite.app.get(OrderCostsReader).costsOf(await kit.api().scopeOf(business), [order.codOrderId]);
  const totalsOf = async (business: BusinessFixture = a(), storeIds?: readonly string[]) =>
    suite.app.get(InventoryTotalsReader).totalsOf(await kit.api().scopeOf(business), storeIds);

  const levelOf = (variantId: string) => orders.stockOf(variantId);

  const expectBooksToAgree = async (variantId: string): Promise<void> => {
    const [journal] = await sql<{ units: number }>(
      `SELECT COALESCE(sum(CASE direction WHEN 'in' THEN quantity WHEN 'out' THEN -quantity ELSE 0 END), 0)::int AS units
       FROM inventory_movement WHERE "variantId" = $1 AND bucket = 'shelf'`,
      [variantId],
    );
    const [held] = await sql<{ units: number }>(
      `SELECT COALESCE(sum(line.held), 0)::int AS units FROM (
         SELECT GREATEST(0, sum(CASE type WHEN 'RELEASE' THEN -quantity ELSE quantity END)) AS held FROM stock_movement
         WHERE "productVariantId" = $1 AND type IN ('ALLOCATION', 'RELEASE', 'SALE') GROUP BY "orderLineId"
       ) line`,
      [variantId],
    );
    expect(await levelOf(variantId)).toEqual({ onHand: journal?.units, allocated: held?.units });
  };

  const whileHeld = async <T>(
    statement: string,
    id: string,
    requests: readonly (() => Promise<T>)[],
  ): Promise<PromiseSettledResult<T>[]> => {
    const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.query(statement, [id]);
      const running: Promise<T>[] = [];
      for (const request of requests) {
        running.push(request());
        await untilSessionsWaitOnALock(suite.app, ANY_STATEMENT, running.length);
      }
      await holder.commitTransaction();
      return await Promise.allSettled(running);
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
    }
  };

  return {
    ...{ a, b, storeOf, sql, port, hear: tracking.hear, cancelOrder: tracking.cancelOrder },
    moveFulfilment: tracking.moveFulfilment,
    ...{ editedAndUnconfirmed, undispatchAsked, runParcelAction: tracking.run },
    ...{ aProduct, counted, sellWhenOut, ordered, handed, undispatched, deliver, publishedOf, consume },
    ...{ movesOf, goodsOutOf, historyOf, costsOf, totalsOf, levelOf, expectBooksToAgree, whileHeld, whileArchived },
  };
}
