import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrderStockSync } from '../../application/order-stock-sync.service';
import type { StockedOrder } from '../../domain/ports/order-stock.port';
import { OrderEventsConsumer } from '../../infrastructure/order-events.consumer';
import { StockEventSignals } from '../../infrastructure/stock-event.signals';

const scope = { businessId: toBusinessId('7') };
const AT = '2026-12-28T10:00:00.000Z';
const ids = { orderId: '3', codOrderId: '900', storeId: '5' };
const PAYLOADS = {
  'order.fulfilment_changed': { ...ids, fulfilmentId: '31', to: 'left', at: AT },
  'order.canceled': { ...ids, from: 'Confirmed', to: 'Cancelled', at: AT, actorKind: 'staff' },
  'order.delivered': { ...ids, at: AT },
  'order.returned': { ...ids, at: AT },
  'order.dispatched': {
    ...ids,
    parcelId: '70',
    carrierAccountId: '8',
    system: 'noest',
    trackingNumber: 'T-1',
    dispatchedAt: AT,
  },
  'parcel.status_changed': {
    ...ids,
    parcelId: '70',
    from: 'in-transit',
    to: 'lost',
    at: AT,
    source: 'staff',
    endId: '6',
  },
  'parcel.end_corrected': {
    ...{ ...ids, parcelId: '70', carrierAccountId: '8', endId: '6', from: 'lost', to: 'on_the_way' },
    ...{ source: 'staff', endedAt: AT, recordedAt: AT },
  },
} as const;
type Topic = keyof typeof PAYLOADS;
const TOPICS = Object.keys(PAYLOADS) as Topic[];

const deliveryOf = (topic: Topic, payload: OutboxDelivery['payload'] = PAYLOADS[topic]): OutboxDelivery => ({
  outboxId: '11',
  createdAt: AT,
  businessId: '7',
  storeId: '5',
  topic,
  aggregateId: '900',
  payload,
  consumer: 'inventory-orders',
  idempotencyKey: '11:inventory-orders',
  attempt: 1,
});

const lines: string[] = [];

function consumerOver(sync: (order: StockedOrder) => Promise<void> = () => Promise.resolve()) {
  const register = vi.fn();
  const service = { sync: (_scope: unknown, order: StockedOrder) => sync(order) };
  const consumer = new OrderEventsConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    service as unknown as OrderStockSync,
    new StockEventSignals(),
  );
  return { consumer, register };
}

beforeEach(() => {
  lines.length = 0;
  vi.spyOn(Logger, 'error').mockImplementation((line) => lines.push(line));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('hearing what became of an order', () => {
  it('listens on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'inventory-orders', topics: TOPICS, queue: 'order-effects' }),
    );
  });

  it.each(TOPICS)('follows the order of %s', async (topic) => {
    const heard: StockedOrder[] = [];
    const { consumer } = consumerOver((order) => {
      heard.push(order);
      return Promise.resolve();
    });

    await consumer.handle(deliveryOf(topic), scope);

    expect(heard).toEqual([{ codOrderId: '900', storeId: '5' }]);
    expect(lines).toEqual([]);
  });

  it.each([
    ['delivered', 'returned'],
    ['returned', 'delivered'],
    ['returned', 'on_the_way'],
    ['lost', 'on_the_way'],
  ] as const)('follows an end corrected from %s to %s', async (from, to) => {
    const heard: StockedOrder[] = [];
    const { consumer } = consumerOver((order) => {
      heard.push(order);
      return Promise.resolve();
    });

    await consumer.handle(deliveryOf('parcel.end_corrected', { ...PAYLOADS['parcel.end_corrected'], from, to }), scope);

    expect(heard).toEqual([{ codOrderId: '900', storeId: '5' }]);
  });

  it.each(['delivered', 'returned', 'lost'])('follows a parcel that ends %s', async (to) => {
    const heard: StockedOrder[] = [];
    const { consumer } = consumerOver((order) => {
      heard.push(order);
      return Promise.resolve();
    });

    await consumer.handle(deliveryOf('parcel.status_changed', { ...PAYLOADS['parcel.status_changed'], to }), scope);

    expect(heard).toEqual([{ codOrderId: '900', storeId: '5' }]);
  });

  it('passes over a stage that ends no parcel', async () => {
    const heard: StockedOrder[] = [];
    const { consumer } = consumerOver((order) => {
      heard.push(order);
      return Promise.resolve();
    });

    await consumer.handle(
      deliveryOf('parcel.status_changed', { ...PAYLOADS['parcel.status_changed'], to: 'in-desk', endId: null }),
      scope,
    );

    expect([heard, lines]).toEqual([[], []]);
  });

  it.each(TOPICS)('parks a malformed %s and logs it', async (topic) => {
    const { consumer } = consumerOver();

    const handling = consumer.handle(deliveryOf(topic, { ...PAYLOADS[topic], storeId: 'x' }), scope);

    await expect(handling).rejects.toMatchObject({ name: 'OutboxParkError' });
    expect(lines).toHaveLength(1);
  });

  it.each([
    ['of an order it follows', PAYLOADS['parcel.status_changed'], ['inventory.sync']],
    ['of a parcel that is still on its way', { ...PAYLOADS['parcel.status_changed'], to: 'in-desk', endId: null }, []],
  ])('traces the sync %s', async (_case, payload, spans) => {
    const tracer = trace.getTracer('cod-platform');
    vi.spyOn(trace, 'getTracer').mockReturnValue(tracer);
    const traced = vi.spyOn(tracer, 'startActiveSpan');
    const { consumer } = consumerOver();

    await consumer.handle(deliveryOf('parcel.status_changed', payload), scope);

    expect(traced.mock.calls.map(([name]) => name)).toEqual(spans);
  });

  it('logs a failure by ids and class only, and hands it back for a retry', async () => {
    const failure = new Error('buyer 0550 has no stock');
    const { consumer } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf('order.dispatched'), scope)).rejects.toBe(failure);

    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      {
        event: 'inventory.sync_failed',
        businessId: '7',
        codOrderId: '900',
        outboxId: '11',
        topic: 'order.dispatched',
        failure: 'Error (unexpected)',
      },
    ]);
  });
});
