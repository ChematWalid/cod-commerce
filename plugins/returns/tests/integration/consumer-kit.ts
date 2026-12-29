import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { BusinessFixture } from '@cod/testing';
import { isGraphQlErrorResult, OrderService } from '@vendure/core';
import { beforeAll, beforeEach, vi } from 'vitest';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ParcelStatusConsumer, RETURNS_CONSUMER_NAME } from '../../infrastructure/parcel-status.consumer';
import { returnsKit } from './returns-kit';

type Topic = 'parcel.status_changed' | 'order.delivered' | 'order.returned';

/** The order's events, handed to the returns consumer when a test says so. */
export function consumerKit(suite: IntakeSuite, dispatching: ReturnType<typeof dispatchKit>) {
  const { inTransaction } = returnsKit(suite, dispatching);
  const { api } = dispatching;
  /** Set `live` to let the real outbox deliver to the consumer; the next test holds it again. */
  const outbox = { live: false };
  let handle: ParcelStatusConsumer['handle'];
  let deliveries = 0;

  beforeAll(() => {
    const consumer = suite.app.get(ParcelStatusConsumer);
    handle = consumer.handle.bind(consumer);
    vi.spyOn(consumer, 'handle').mockImplementation((delivery, scope) =>
      outbox.live ? handle(delivery, scope) : Promise.resolve(),
    );
  });
  beforeEach(() => {
    outbox.live = false;
  });

  const deliver = (topic: Topic, payload: OutboxDelivery['payload'], business: BusinessFixture): Promise<void> => {
    const outboxId = String((deliveries += 1));
    const delivery: OutboxDelivery = {
      outboxId,
      createdAt: new Date().toISOString(),
      businessId: business.businessId,
      storeId: null,
      topic,
      aggregateId: null,
      payload,
      consumer: RETURNS_CONSUMER_NAME,
      idempotencyKey: `${outboxId}:${RETURNS_CONSUMER_NAME}`,
      attempt: 1,
    };
    return inTransaction((scope) => handle(delivery, scope), business);
  };

  /** The order's events of the consumer's topics, as they were published, oldest first. */
  const publishedOf = (codOrderId: string) =>
    api().sql<{ topic: Topic; payload: OutboxDelivery['payload'] }>(
      `SELECT topic, payload FROM outbox_event
       WHERE "aggregateId" = $1 AND topic IN ('parcel.status_changed', 'order.delivered', 'order.returned')
       ORDER BY "createdAt", id`,
      [codOrderId],
    );

  /** Delivers every such event of the order once more; their topics. */
  const consume = async (codOrderId: string): Promise<Topic[]> => {
    const events = await publishedOf(codOrderId);
    for (const { topic, payload } of events) await deliver(topic, payload, suite.fixtures.a);
    return events.map(({ topic }) => topic);
  };

  /** Delivers the order's one event of `topic`. */
  const consumeOne = async (codOrderId: string, topic: Topic): Promise<void> => {
    const event = (await publishedOf(codOrderId)).find((published) => published.topic === topic);
    if (event === undefined) throw new Error(`no ${topic} event`);
    await deliver(topic, event.payload, suite.fixtures.a);
  };

  /** Tells `business` that something happened to the order, whoever's it is; `change` spoils or changes the payload. */
  const tell = async (topic: Topic, codOrderId: string, change: object = {}, business = suite.fixtures.a) => {
    const row = await api().sql<{ orderId: number; storeId: string }>(
      'SELECT "orderId", "storeId" FROM cod_order WHERE id = $1',
      [codOrderId],
    );
    const { orderId = 0, storeId = '' } = row[0] ?? {};
    const facts = { codOrderId, storeId, orderId: String(orderId), at: new Date().toISOString() };
    const moved = { parcelId: '77', from: 'in-transit', to: 'returned', source: 'carrier' };
    const payload = { ...facts, ...(topic === 'parcel.status_changed' ? moved : {}), ...change };
    await deliver(topic, payload, business);
  };

  /** Moves the order on Vendure's own screens; the state it answers. */
  const moveOrder = async ({ orderId }: ConfirmedOrder, state: 'Returned'): Promise<string> => {
    const ctx = await storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');
    const answer = await suite.app.get(OrderService).transitionToState(ctx, orderId, state);
    return isGraphQlErrorResult(answer) ? answer.message : answer.state;
  };

  const standingToldOf = async (codOrderId: string): Promise<string> => {
    const told = await api().sql<{ kind: string }>(
      `SELECT r.kind FROM outbox_event e JOIN return_record r ON r.id = (e.payload->>'returnId')::bigint
         WHERE e.topic = 'return.standing_changed' AND e."aggregateId" = $1 ORDER BY e.id`,
      [codOrderId],
    );
    return told.map(({ kind }) => kind).join(' ');
  };

  return { outbox, standingToldOf, consume, consumeOne, tell, moveOrder };
}
