import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { type OutboxPayload, type OutboxTopic, type TenantScope, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CustomerProjection, ProjectionOutcome } from '../../application/customer-projection.service';
import { CUSTOMERS_METRICS, CUSTOMERS_SPANS } from '../../domain/constants';
import { CustomerProjectionConsumer } from '../../infrastructure/customer-projection.consumer';
import { projectionWorld } from '../fakes/projection-world';
import { countsOf, recordingSignals } from '../fakes/recording-signals';

const SCOPE: TenantScope = { businessId: toBusinessId('9601') };
const PHONE = '+213661000201';

const delivery = (topic: OutboxTopic, payload: OutboxPayload, aggregateId: string | null = null): OutboxDelivery => ({
  outboxId: '77',
  createdAt: '2026-12-01T10:00:00.000Z',
  businessId: '9601',
  storeId: null,
  topic,
  aggregateId,
  payload,
  consumer: 'customers-projection',
  idempotencyKey: '77:customers-projection',
  attempt: 1,
});

/** The consumer over a projection that records what it was asked; `fail` makes every call throw. */
function consumerWith(options: { fail?: boolean; outcome?: ProjectionOutcome } = {}) {
  const calls: string[] = [];
  const projection = {
    orderChanged: (_scope: TenantScope, id: string) => {
      calls.push(`order:${id}`);
      if (options.fail === true) return Promise.reject(new Error('lock timeout'));
      return Promise.resolve(options.outcome ?? 'applied');
    },
    banChanged: (_scope: TenantScope, phone: string) => {
      calls.push(`ban:${phone}`);
      return Promise.resolve();
    },
  } as unknown as CustomerProjection;
  const registry = { register: () => undefined } as never;
  const { signals, recorded, spans } = recordingSignals();
  const consumer = new CustomerProjectionConsumer(registry, projection, signals);
  return { consumer, calls, events: () => countsOf(recorded, CUSTOMERS_METRICS.projectionEvents), spans };
}

const BAN = { blockId: '5', phone: PHONE, deviceKey: null, reason: 'fake_orders' };
const STATUS = {
  orderId: '12',
  codOrderId: '901',
  storeId: '3',
  from: 'Shipped',
  to: 'Delivered',
  at: '2026-12-01T10:00:00.000Z',
  actorKind: 'carrier',
};

describe('customer projection consumer (D4700, D4706)', () => {
  it('recounts the order a placed or status event names', async () => {
    // Arrange
    const { consumer, calls } = consumerWith();

    // Act
    await consumer.handle(delivery('order.placed', { orderId: '12' }, '900'), SCOPE);
    await consumer.handle(delivery('order.status_changed', STATUS, '900'), SCOPE);

    // Assert
    expect(calls).toEqual(['order:900', 'order:901']);
  });

  it("recounts the order an edit of its total or of its buyer's contact names (D4310)", async () => {
    // Arrange
    const { consumer, calls } = consumerWith();
    const edited = {
      orderId: '12',
      codOrderId: '902',
      storeId: '3',
      totalBefore: 2500,
      totalAfter: 3100,
      actorKind: 'staff',
    };
    const contact = { orderId: '12', codOrderId: '903', storeId: '3' };

    // Act
    await consumer.handle(delivery('order.edited', edited, '902'), SCOPE);
    await consumer.handle(delivery('order.contact_edited', contact, '903'), SCOPE);

    // Assert
    expect(calls).toEqual(['order:902', 'order:903']);
  });

  it.each(['delivered', 'returned', 'lost'])('recounts the order of a parcel that is %s', async (to) => {
    // Arrange
    const { consumer, calls } = consumerWith();
    const facts = { orderId: '12', codOrderId: '904', storeId: '3', at: STATUS.at };
    const moved = { ...facts, parcelId: '77', from: 'in-transit', to, source: 'carrier' };

    // Act
    await consumer.handle(delivery('parcel.status_changed', moved, '904'), SCOPE);

    // Assert
    expect(calls).toEqual(['order:904']);
  });

  it.each(['77', null])('recounts the order whose accepted goods changed, acceptance %s', async (acceptanceId) => {
    const { consumer, calls } = consumerWith();
    const facts = { changeId: '78', codOrderId: '906', orderId: '12', storeId: '3', acceptanceId };

    await consumer.handle(delivery('order.acceptance_changed', { ...facts, recordedAt: STATUS.at }, '906'), SCOPE);

    expect(calls).toEqual(['order:906']);
  });

  it('recounts the order of a parcel whose recorded end was wrong, whose own state may not move', async () => {
    const { consumer, calls } = consumerWith();
    const facts = { orderId: '12', codOrderId: '905', storeId: '3', parcelId: '77', carrierAccountId: '8' };
    const corrected = { ...facts, endId: '6', from: 'delivered', to: 'on_the_way', source: 'staff' };
    const times = { endedAt: STATUS.at, recordedAt: STATUS.at };

    await consumer.handle(delivery('parcel.end_corrected', { ...corrected, ...times }, '905'), SCOPE);

    expect(calls).toEqual(['order:905']);
  });

  it('refreshes the stored "spent" of a cancelled order once delivered, and takes it back once that was wrong', async () => {
    // Arrange
    const world = projectionWorld();
    const codOrderId = world.place(SCOPE, PHONE, 'Cancelled', 3_500);
    const consumer = new CustomerProjectionConsumer(
      { register: () => undefined } as never,
      world.projection,
      recordingSignals().signals,
    );
    const ids = { orderId: '12', codOrderId, storeId: '3', parcelId: '77' };
    const delivered = { ...ids, at: STATUS.at, from: 'in-transit', to: 'delivered', source: 'carrier' };
    const corrected = {
      ...{ ...ids, carrierAccountId: '8', endId: '6', from: 'delivered', to: 'on_the_way', source: 'staff' },
      ...{ endedAt: STATUS.at, recordedAt: STATUS.at },
    };
    const spentAfter = async (topic: OutboxTopic, payload: OutboxPayload) => {
      await world.inTransaction(SCOPE, (tx) => consumer.handle(delivery(topic, payload, codOrderId), tx));
      return world.rowOf(SCOPE, PHONE)?.['spent'];
    };

    // Act
    world.endParcel(codOrderId, { deliveredAt: new Date(STATUS.at) });
    const once = await spentAfter('parcel.status_changed', delivered);
    world.takeBackParcelEnd(codOrderId);
    const taken = await spentAfter('parcel.end_corrected', corrected);

    // Assert
    expect([once, taken]).toEqual([3_500, 0]);
  });

  it.each(['in-transit', 'returning'])('recounts nothing for a parcel that is %s', async (to) => {
    // Arrange
    const { consumer, calls, events } = consumerWith();
    const facts = { orderId: '12', codOrderId: '904', storeId: '3', at: STATUS.at };
    const moved = { ...facts, parcelId: '77', from: 'to-desk', to, source: 'carrier' };

    // Act
    await consumer.handle(delivery('parcel.status_changed', moved, '904'), SCOPE);

    // Assert
    expect(calls).toEqual([]);
    expect(events()).toEqual([[{ outcome: 'skipped' }, 1]]);
  });

  it('subscribes to the order edit and parcel topics', () => {
    // Arrange
    const topics: string[] = [];
    const registry = { register: (consumer: { topics: string[] }) => topics.push(...consumer.topics) } as never;
    const consumer = new CustomerProjectionConsumer(registry, {} as CustomerProjection, recordingSignals().signals);

    // Act
    consumer.onModuleInit();

    // Assert
    expect(topics).toEqual(
      expect.arrayContaining([
        ...['order.edited', 'order.contact_edited'],
        ...['parcel.status_changed', 'parcel.end_corrected'],
      ]),
    );
  });

  it('re-reads the standing of a banned or unbanned phone and ignores a device ban', async () => {
    // Arrange
    const { consumer, calls } = consumerWith();
    const device = { ...BAN, phone: null, deviceKey: '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11' };

    // Act
    await consumer.handle(delivery('customer.banned', BAN), SCOPE);
    await consumer.handle(delivery('customer.unbanned', BAN), SCOPE);
    await consumer.handle(delivery('customer.banned', device), SCOPE);

    // Assert
    expect(calls).toEqual([`ban:${PHONE}`, `ban:${PHONE}`]);
  });

  it('parks a delivery whose payload can never be read', async () => {
    // Arrange
    const { consumer, calls } = consumerWith();

    // Act
    const noOrder = consumer.handle(delivery('order.placed', { orderId: '12' }, null), SCOPE);
    const badStatus = consumer.handle(delivery('order.status_changed', { codOrderId: 'x' }), SCOPE);
    const badBan = consumer.handle(delivery('customer.banned', { blockId: '5' }), SCOPE);

    // Assert
    await expect(noOrder).resolves.toBeUndefined();
    await expect(badStatus).resolves.toBeUndefined();
    await expect(badBan).resolves.toBeUndefined();
    expect(calls).toEqual([]);
  });

  it('rethrows a failed recount so the outbox retries it', async () => {
    // Arrange
    const { consumer } = consumerWith({ fail: true });

    // Act
    const attempt = consumer.handle(delivery('order.placed', { orderId: '12' }, '900'), SCOPE);

    // Assert
    await expect(attempt).rejects.toThrow('lock timeout');
  });

  it('counts each delivery by outcome in a span, with no business, order or phone label', async () => {
    // Arrange
    const ok = consumerWith();
    const skipped = consumerWith({ outcome: 'skipped' });
    const failing = consumerWith({ fail: true });

    // Act
    await ok.consumer.handle(delivery('order.placed', { orderId: '12' }, '900'), SCOPE);
    await ok.consumer.handle(delivery('customer.banned', BAN), SCOPE);
    await ok.consumer.handle(
      delivery('customer.banned', { ...BAN, phone: null, deviceKey: '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11' }),
      SCOPE,
    );
    await skipped.consumer.handle(delivery('order.placed', { orderId: '12' }, '900'), SCOPE);
    await ok.consumer.handle(delivery('order.placed', { orderId: '12' }, null), SCOPE);
    await failing.consumer.handle(delivery('order.placed', { orderId: '12' }, '900'), SCOPE).catch(() => undefined);

    // Assert
    expect(ok.events()).toEqual([
      [{ outcome: 'applied' }, 1],
      [{ outcome: 'applied' }, 1],
      [{ outcome: 'skipped' }, 1],
      [{ outcome: 'parked' }, 1],
    ]);
    expect(skipped.events()).toEqual([[{ outcome: 'skipped' }, 1]]);
    expect(failing.events()).toEqual([[{ outcome: 'failed' }, 1]]);
    expect(failing.spans).toEqual([{ name: CUSTOMERS_SPANS.projection, failed: true }]);
    expect(ok.spans.map((span) => span.failed)).toEqual([false, false, false, false]);
  });
});
