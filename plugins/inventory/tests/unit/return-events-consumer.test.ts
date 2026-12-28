import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { ApplyReturnService, ProcessedReturn } from '../../application/apply-return.service';
import type { ReversedReturn, ReverseReturnService } from '../../application/reverse-return.service';
import { ReturnEventsConsumer } from '../../infrastructure/return-events.consumer';

const scope = { businessId: toBusinessId('7') };
const AT = '2026-12-28T10:00:00.000Z';
const PAYLOAD = {
  ...{ returnId: '80', codOrderId: '900', orderId: '3', storeId: '5', parcelId: '71', exchangeOrderId: '901' },
  ...{ kind: 'exchange', processedAt: AT, lines: '1:42:2:1:1,:43:1:0:0' },
};
const deliveryOf = (payload: OutboxDelivery['payload'] = PAYLOAD): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: AT, businessId: '7', storeId: '5', topic: 'return.processed', aggregateId: '900' },
  ...{ payload, consumer: 'inventory-returns', idempotencyKey: '11:inventory-returns', attempt: 1 },
});

function consumerOver(apply: ApplyReturnService['apply'] = () => Promise.resolve()) {
  const register = vi.fn();
  const failed = vi.fn();
  const reversed: ReversedReturn[] = [];
  const reverse: ReverseReturnService['apply'] = (_scope, asked) => {
    reversed.push(asked);
    return Promise.resolve();
  };
  const consumer = new ReturnEventsConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { apply } as unknown as ApplyReturnService,
    { apply: reverse } as unknown as ReverseReturnService,
    { failed },
  );
  return { consumer, register, failed, reversed };
}

describe('hearing that a return was processed', () => {
  it('listens on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'inventory-returns',
        topics: ['return.processed', 'return.reversed'],
        queue: 'order-effects',
      }),
    );
  });

  it("hands over the return of the original order, in the event's own business", async () => {
    const heard: [unknown, ProcessedReturn][] = [];
    const { consumer, failed } = consumerOver((of, processed) => {
      heard.push([of, processed]);
      return Promise.resolve();
    });

    await consumer.handle(deliveryOf(), scope);

    const lines = [
      { productId: '1', variantId: '42', restockQty: 2, damagedQty: 1, missingQty: 1 },
      { productId: null, variantId: '43', restockQty: 1, damagedQty: 0, missingQty: 0 },
    ];
    const processed = { returnId: '80', codOrderId: '900', storeId: '5', parcelId: '71', at: new Date(AT), lines };
    expect(heard).toEqual([[scope, processed]]);
    expect(failed).not.toHaveBeenCalled();
  });

  it('hands over a return that never happened, and parks a malformed one', async () => {
    const { consumer, reversed } = consumerOver();
    const payload = { returnId: '80', codOrderId: '900', storeId: '5', endId: '6', recordedAt: AT };
    const delivery = { ...deliveryOf(payload), topic: 'return.reversed' } as const;

    await consumer.handle(delivery, scope);

    expect(reversed).toEqual([{ returnId: '80', codOrderId: '900', storeId: '5', endId: '6', at: new Date(AT) }]);
    await expect(consumer.handle({ ...delivery, payload: {} }, scope)).rejects.toMatchObject({
      name: 'OutboxParkError',
    });
  });

  it('parks a malformed delivery and counts it', async () => {
    const { consumer, failed } = consumerOver();
    const malformed = deliveryOf({ ...PAYLOAD, lines: '1:42:-2:1:1' });

    await expect(consumer.handle(malformed, scope)).rejects.toMatchObject({ name: 'OutboxParkError' });

    expect(failed).toHaveBeenCalledWith(malformed, expect.objectContaining({ name: 'OutboxParkError' }));
  });

  it('counts a failure and hands it back for a retry', async () => {
    const failure = new Error('the stock is locked');
    const { consumer, failed } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf(), scope)).rejects.toBe(failure);

    expect(failed).toHaveBeenCalledWith(deliveryOf(), failure);
  });
});
