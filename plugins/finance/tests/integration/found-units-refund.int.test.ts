import { randomUUID } from 'node:crypto';
import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import {
  INVENTORY_MOVEMENT_SCHEMA,
  InventoryPlugin,
  MOVEMENT_PLACES_ADD_UP_SQL,
  STORE_FIRST_LOCATION_SQL,
} from '@cod/plugin-inventory';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import {
  IDEMPOTENCY_KEY_HEADER,
  INVENTORY_ROUTES,
  type OutboxTopic,
  type SettleMissingBody,
  TRACKING_ROUTES,
} from '@cod/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { consumerKit } from '../../../returns/tests/integration/consumer-kit';
import { processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import {
  CARRIER_CHARGE_GUARDS_SQL,
  FINANCE_DUE_GUARDS_SQL,
  FinancePlugin,
  WALLET_TRANSACTION_SCHEMA,
  WALLET_TRANSACTION_WALLET_FK_SQL,
} from '../../index';
import {
  FINANCE_REFUND_DUE_CONSUMER,
  REFUND_TOPICS,
  RefundDueConsumer,
} from '../../infrastructure/dues/refund-due.consumer';
import { refundsKit } from './refunds-kit';

type PublishedEvent = Pick<OutboxDelivery, 'outboxId' | 'storeId' | 'topic' | 'aggregateId' | 'payload'> & {
  readonly createdAt: Date;
};

const suite = dispatchSuite(894, {
  after: [TrackingPlugin, ReturnsPlugin, CatalogPacksPlugin, InventoryPlugin, FinancePlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA, INVENTORY_MOVEMENT_SCHEMA, WALLET_TRANSACTION_SCHEMA],
  statementsBeforeStores: [
    WALLET_TRANSACTION_WALLET_FK_SQL,
    ...CARRIER_CHARGE_GUARDS_SQL,
    ...FINANCE_DUE_GUARDS_SQL,
    ...STORE_FIRST_LOCATION_SQL,
    ...MOVEMENT_PLACES_ADD_UP_SQL,
  ],
});
const dispatching = dispatchKit(suite, orderEditKit(suite));
const { api } = dispatching;
const buyers = orderProcessKit(suite);
const returns = returnsKit(suite, dispatching);
const { processReturn, goodsOf } = processKit(dispatching);
consumerKit(suite, dispatching);
const { proposalsOf } = refundsKit({
  app: () => suite.app,
  newId: randomUUID,
  sql: (statement, parameters) => api().sql(statement, [...(parameters ?? [])]),
  inTransaction: (_businessId, work) => returns.inTransaction(work),
});

const SETTLED: OutboxTopic = 'return.missing_settled';
const [ONE_UNIT, BOTH_UNITS] = ['2500', '5000'];

describe('the refund of a buyer whose missing unit is settled', { timeout: TEST_TIMEOUT_MS }, () => {
  let handle: RefundDueConsumer['handle'];

  beforeAll(async () => {
    const consumer = suite.app.get(RefundDueConsumer);
    handle = consumer.handle.bind(consumer);
    vi.spyOn(consumer, 'handle').mockResolvedValue();
    await api().asOwner(suite.fixtures.a);
  });

  const publishedOf = ({ codOrderId }: ConfirmedOrder, topics: readonly OutboxTopic[]): Promise<PublishedEvent[]> =>
    api().sql<PublishedEvent>(
      `SELECT id::text AS "outboxId", "createdAt", "storeId"::text AS "storeId", topic,
         "aggregateId"::text AS "aggregateId", payload
       FROM outbox_event WHERE payload->>'codOrderId' = $1 AND topic = ANY($2) ORDER BY "createdAt", id`,
      [codOrderId, [...topics]],
    );
  const deliver = async (order: ConfirmedOrder, topics: readonly OutboxTopic[]): Promise<number> => {
    const events = await publishedOf(order, topics);
    for (const { createdAt, ...event } of events) {
      const delivery: OutboxDelivery = {
        ...{ ...event, createdAt: createdAt.toISOString(), businessId: suite.fixtures.a.businessId, attempt: 1 },
        ...{
          consumer: FINANCE_REFUND_DUE_CONSUMER,
          idempotencyKey: `${event.outboxId}:${FINANCE_REFUND_DUE_CONSUMER}`,
        },
      };
      await returns.inTransaction((tx) => handle(delivery, tx));
    }
    return events.length;
  };
  const proposedFor = async ({ codOrderId }: ConfirmedOrder) =>
    (await proposalsOf([codOrderId])).map(({ returnId, amounts }) => ({ returnId, amounts }));

  const post = async (path: string, body: object, key: string = randomUUID()): Promise<Record<string, unknown>> => {
    const answer = await api().rest('POST', path, body, { [IDEMPOTENCY_KEY_HEADER]: key });
    expect(answer.status, answer.text).toBeLessThan(300);
    return answer.body;
  };
  const settle = (id: string, change: Partial<SettleMissingBody> = {}, key?: string) =>
    post(
      pathOf(INVENTORY_ROUTES.settleMissing, id),
      { from: 'missing', outcome: 'restock', quantity: 1, seen: 1, ...change },
      key,
    );

  const broughtToTheBuyer = async (title: string, isCounted: boolean): Promise<ConfirmedOrder> => {
    const [store] = suite.fixtures.a.stores;
    const { product } = await post('/catalog/products', { title, status: 'active', price: 2_500 });
    const variantId = (product as { variants: { id: string }[] }).variants[0]?.id ?? '';
    if (isCounted) await post(INVENTORY_ROUTES.batch, { inventories: [{ variantId, quantity: 5, price: 900 }] });
    const placed = await buyers.place(store, variantId, 2);
    await buyers.move(store, placed.orderId, 'Confirmed');
    const order = { ...placed, storeId: store.id };
    await returns.hear(await returns.dispatched(order), 'delivered', { source: 'staff', actorId: 1 });
    return order;
  };
  const oneOfTwoArrived = async (title: string, { isCounted = true } = {}) => {
    const order = await broughtToTheBuyer(title, isCounted);
    const { codOrderId } = order;
    const returnId = await returns.opened(codOrderId, { itemId: await returns.lineOf(codOrderId), quantity: 2 });
    const came = { ...(await goodsOf(codOrderId)), totalQuantity: 1, damageQuantity: 0 };
    const processed = await processReturn(returnId, { products: [came] });
    expect(processed.status, processed.text).toBe(200);
    await deliver(order, REFUND_TOPICS);
    expect(await proposedFor(order)).toEqual([{ returnId, amounts: [ONE_UNIT] }]);
    await api().sql(`UPDATE goods_back SET "missingSince" = "missingSince" - interval '7 days' WHERE "returnId" = $1`, [
      returnId,
    ]);
    const [missing] = await api().sql<{ id: string }>('SELECT id::text AS id FROM goods_back WHERE "returnId" = $1', [
      returnId,
    ]);
    return { id: missing?.id ?? '', order, returnId };
  };
  const movesOf = ({ codOrderId }: ConfirmedOrder) =>
    api().sql<{ reason: string }>(
      'SELECT reason FROM inventory_movement WHERE "codOrderId" = $1 ORDER BY "recordedAt", id',
      [codOrderId],
    );

  it.each([
    ['a counted product', true],
    ['a product nobody counts', false],
  ])(
    'rises once when the other unit of %s is found a week later, however often it is told',
    async (name, isCounted) => {
      const { id, order, returnId } = await oneOfTwoArrived(`Found: ${name}`, { isCounted });
      const key = randomUUID();

      await settle(id, {}, key);
      await settle(id, {}, key);
      const told = [await deliver(order, [SETTLED]), await deliver(order, [SETTLED])];

      expect(told).toEqual([1, 1]);
      expect(await proposedFor(order)).toEqual([{ returnId, amounts: [ONE_UNIT, BOTH_UNITS] }]);
      const reasons = (await movesOf(order)).map(({ reason }) => reason);
      expect(reasons).toEqual(
        isCounted ? ['order_dispatched', 'return_restocked', 'return_missing', 'missing_found'] : [],
      );
    },
  );

  it('stays as it was when the unit is written off, and rises when it is found after all', async () => {
    const { id, order, returnId } = await oneOfTwoArrived('Written off, then found');

    await settle(id, { outcome: 'written-off' });
    await deliver(order, [SETTLED]);
    const whileWrittenOff = await proposedFor(order);
    await settle(id, { from: 'written-off' });
    const told = await deliver(order, [SETTLED]);

    expect(whileWrittenOff).toEqual([{ returnId, amounts: [ONE_UNIT] }]);
    expect(told).toBe(2);
    expect(await proposedFor(order)).toEqual([{ returnId, amounts: [ONE_UNIT, BOTH_UNITS] }]);
  });

  it('rises for a unit that came back damaged as for a good one', async () => {
    const { id, order, returnId } = await oneOfTwoArrived('Found damaged');

    await settle(id, { outcome: 'damaged' });
    await deliver(order, [SETTLED]);

    expect(await proposedFor(order)).toEqual([{ returnId, amounts: [ONE_UNIT, BOTH_UNITS] }]);
  });

  it('is nothing once the return never happened, the found unit included', async () => {
    const { id, order, returnId } = await oneOfTwoArrived('Undone');
    await settle(id);
    await deliver(order, [SETTLED]);

    const { endId } = await dispatching.orderRowOf(order);
    const correction = { endId: String(endId), to: 'on_the_way', reverseReturnIds: [returnId] };
    await post(pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId), correction);
    await deliver(order, ['return.reversed', SETTLED]);

    expect(await proposedFor(order)).toEqual([{ returnId, amounts: [ONE_UNIT, BOTH_UNITS, '0'] }]);
  });
});
