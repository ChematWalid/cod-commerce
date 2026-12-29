import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { OpenDueService } from '../../application/dues/open-due.service';
import { RefundDueConsumer } from '../../infrastructure/dues/refund-due.consumer';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { MOVEMENT } from '../fakes/stock-movement';

const SCOPE = { businessId: toBusinessId('9') };
const deliveryOf = (topic: OutboxDelivery['topic'], payload: OutboxDelivery['payload']): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5' },
  ...{ topic, aggregateId: '42', payload, consumer: 'finance-refund-due', attempt: 1 },
  idempotencyKey: '11:finance-refund-due',
});

function consumerOver(refresh: OpenDueService['refresh'] = () => Promise.resolve('posted')) {
  const refreshed = vi.fn(refresh);
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new RefundDueConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { refresh: refreshed } as unknown as OpenDueService,
    { handled, failed } as unknown as FinanceEventSignals,
  );
  return { consumer, refreshed, register, handled, failed };
}

describe('hearing that a refund may have changed', () => {
  it('listens to every end, correction and return on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    const topics = ['parcel.status_changed', 'parcel.end_corrected', 'order.delivered', 'order.returned'];
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ name: 'finance-refund-due', queue: 'order-effects' },
        topics: [
          ...topics,
          'return.processed',
          'return.reversed',
          'return.standing_changed',
          'stock.movement_recorded',
        ],
      }),
    );
  });

  it.each([
    ['order.delivered', {}],
    ['order.returned', {}],
    ['return.processed', { kind: 'refused' }],
    ['return.reversed', { endId: null }],
    ['return.standing_changed', {}],
    ['parcel.end_corrected', { to: 'on_the_way' }],
    ['parcel.status_changed', { to: 'delivered' }],
    ['parcel.status_changed', { to: 'returned' }],
    ['parcel.status_changed', { to: 'lost' }],
    ['stock.movement_recorded', { reason: 'missing_found' }],
    ['stock.movement_recorded', { reason: 'missing_damaged' }],
  ] as const)('works out the order of a %s %o again, reading only its id', async (topic, facts) => {
    const { consumer, refreshed, handled } = consumerOver();

    await consumer.handle(deliveryOf(topic, { codOrderId: '42', ...facts }), SCOPE);

    expect(refreshed.mock.calls).toEqual([[SCOPE, '42']]);
    expect(handled).toHaveBeenCalledWith(SCOPE, 'refund-due', 'posted');
  });

  it('ignores a parcel that is still on its way', async () => {
    const { consumer, refreshed, handled } = consumerOver();

    await consumer.handle(deliveryOf('parcel.status_changed', { codOrderId: '42', to: 'in-transit' }), SCOPE);

    expect(refreshed).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalledWith(SCOPE, 'refund-due', 'ignored');
  });

  it.each([
    ['received', null],
    ['return_missing', '42'],
    ['missing_written_off', '42'],
    ['a reason of a later version', '42'],
  ])('ends at once for stock moved because of "%s"', async (reason, codOrderId) => {
    const { consumer, refreshed, handled } = consumerOver();

    await consumer.handle(deliveryOf('stock.movement_recorded', { ...MOVEMENT, reason, codOrderId }), SCOPE);

    expect(refreshed).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalledWith(SCOPE, 'refund-due', 'ignored');
  });

  it('parks a unit found that names no order', async () => {
    const { consumer, refreshed } = consumerOver();
    const orphan = deliveryOf('stock.movement_recorded', { ...MOVEMENT, reason: 'missing_found' });

    await expect(consumer.handle(orphan, SCOPE)).rejects.toMatchObject({ name: 'OutboxParkError' });
    expect(refreshed).not.toHaveBeenCalled();
  });

  it('parks a malformed payload and lets any other failure be told again, counting both', async () => {
    const lost = new Error('no such order');
    const { consumer, failed } = consumerOver(() => Promise.reject(lost));

    await expect(consumer.handle(deliveryOf('order.delivered', {}), SCOPE)).rejects.toMatchObject({
      name: 'OutboxParkError',
    });
    await expect(consumer.handle(deliveryOf('order.delivered', { codOrderId: '42' }), SCOPE)).rejects.toBe(lost);
    expect(failed).toHaveBeenCalledTimes(2);
  });
});
