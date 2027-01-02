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
import type { OutboxTopic } from '@cod/shared';
import { beforeAll, vi } from 'vitest';
import { type ConfirmedOrder, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { type IntakeSuite, sql } from '../../../order-intake/tests/integration/order-intake-http-kit';
import type { returnsKit } from '../../../returns/tests/integration/returns-kit';
import {
  CARRIER_CHARGE_GUARDS_SQL,
  FINANCE_DUE_GUARDS_SQL,
  FinancePlugin,
  WALLET_TRANSACTION_SCHEMA,
  WALLET_TRANSACTION_WALLET_FK_SQL,
} from '../../index';
import { FINANCE_REFUND_DUE_CONSUMER, RefundDueConsumer } from '../../infrastructure/dues/refund-due.consumer';
import { refundsKit } from './refunds-kit';

type PublishedEvent = Pick<OutboxDelivery, 'outboxId' | 'storeId' | 'topic' | 'aggregateId' | 'payload'> & {
  readonly createdAt: Date;
};

export const refundEventsSuite = (snowflakeWorkerId: number): IntakeSuite =>
  dispatchSuite(snowflakeWorkerId, {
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

export function refundEventsKit(suite: IntakeSuite, { inTransaction }: ReturnType<typeof returnsKit>) {
  const query = <T>(statement: string, parameters: readonly unknown[] = []) => sql<T>(suite.app, statement, parameters);
  const { proposalsOf } = refundsKit({
    app: () => suite.app,
    newId: randomUUID,
    sql: query,
    inTransaction: (_businessId, work) => inTransaction(work),
  });
  let handle: RefundDueConsumer['handle'];

  beforeAll(() => {
    const consumer = suite.app.get(RefundDueConsumer);
    handle = consumer.handle.bind(consumer);
    vi.spyOn(consumer, 'handle').mockResolvedValue();
  });

  const publishedOf = ({ codOrderId }: ConfirmedOrder, topics: readonly OutboxTopic[]): Promise<PublishedEvent[]> =>
    query<PublishedEvent>(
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
      await inTransaction((tx) => handle(delivery, tx));
    }
    return events.length;
  };
  const proposedFor = async ({ codOrderId }: ConfirmedOrder) =>
    (await proposalsOf([codOrderId])).map(({ returnId, amounts }) => ({ returnId, amounts }));

  return { deliver, proposedFor };
}
