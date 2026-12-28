import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeardOrder, OrderStockSync } from '../../application/order-stock-sync.service';
import { INVENTORY_METRICS } from '../../domain/constants';
import { OrderEventsConsumer } from '../../infrastructure/order-events.consumer';
import { StockEventSignals } from '../../infrastructure/stock-event.signals';

const scope = { businessId: toBusinessId('7') };
const AT = '2026-12-28T10:00:00.000Z';
const ids = { orderId: '3', codOrderId: '900', storeId: '5' };
const PAYLOADS = {
  'order.fulfilment_changed': { ...ids, fulfilmentId: '31', to: 'left', at: AT },
  'order.canceled': { ...ids, from: 'Confirmed', to: 'Cancelled', at: AT, actorKind: 'staff' },
  'order.dispatched': {
    ...ids,
    parcelId: '70',
    carrierAccountId: '8',
    system: 'noest',
    trackingNumber: 'T-1',
    dispatchedAt: AT,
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

const counted: [string, number, Attributes][] = [];
const lines: string[] = [];

function consumerOver(sync: (order: HeardOrder) => Promise<void> = () => Promise.resolve()) {
  const register = vi.fn();
  const service = { sync: (_scope: unknown, order: HeardOrder) => sync(order) };
  const consumer = new OrderEventsConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    service as unknown as OrderStockSync,
    new StockEventSignals(),
  );
  return { consumer, register };
}

beforeEach(() => {
  counted.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => counted.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'error').mockImplementation((line) => lines.push(line));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('hearing what became of an order', () => {
  it('listens on the order-effects queue, and starts each failure count at zero', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();
    new StockEventSignals().onApplicationBootstrap();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'inventory-orders', topics: TOPICS, queue: 'order-effects' }),
    );
    expect(counted).toEqual(
      [...TOPICS, 'return.processed'].map((topic) => [INVENTORY_METRICS.stockEventsFailed, 0, { topic }]),
    );
  });

  it.each(TOPICS)('follows the order of %s', async (topic) => {
    const heard: HeardOrder[] = [];
    const { consumer } = consumerOver((order) => {
      heard.push(order);
      return Promise.resolve();
    });

    await consumer.handle(deliveryOf(topic), scope);

    expect(heard).toEqual([{ codOrderId: '900', storeId: '5', at: new Date(AT) }]);
    expect([counted, lines]).toEqual([[], []]);
  });

  it.each(TOPICS)('parks a malformed %s and counts it', async (topic) => {
    const { consumer } = consumerOver();

    const handling = consumer.handle(deliveryOf(topic, { ...PAYLOADS[topic], storeId: 'x' }), scope);

    await expect(handling).rejects.toMatchObject({ name: 'OutboxParkError' });
    expect(counted).toEqual([[INVENTORY_METRICS.stockEventsFailed, 1, { topic }]]);
  });

  it('counts and logs a failure by ids and class only, and hands it back for a retry', async () => {
    const failure = new Error('buyer 0550 has no stock');
    const { consumer } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf('order.dispatched'), scope)).rejects.toBe(failure);

    expect(counted).toEqual([[INVENTORY_METRICS.stockEventsFailed, 1, { topic: 'order.dispatched' }]]);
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

  it('never lets a failing meter hide the failure', async () => {
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });
    const failure = new Error('the real one');
    const { consumer } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf('order.canceled'), scope)).rejects.toBe(failure);
  });
});
