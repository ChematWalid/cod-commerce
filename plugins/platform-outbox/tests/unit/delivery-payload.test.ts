import { describe, expect, it } from 'vitest';
import { payloadOf } from '../../domain/delivery-payload';
import { OutboxParkError } from '../../domain/errors';
import type { OutboxDelivery } from '../../domain/outbox-event';

const DELIVERY: OutboxDelivery = {
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5', aggregateId: '42' },
  ...{ topic: 'order.placed', payload: { codOrderId: '42' }, attempt: 1 },
  ...{ consumer: 'test', idempotencyKey: '11:test' },
};

describe('what a delivery says', () => {
  it('is what the schema reads of its payload', () => {
    const schema = { safeParse: (payload: unknown) => ({ success: true, data: [payload] }) as const };

    expect(payloadOf(schema, DELIVERY)).toEqual([{ codOrderId: '42' }]);
  });

  it('parks the delivery when it does not fit the schema, and names its topic', () => {
    const read = () => payloadOf({ safeParse: () => ({ success: false }) as const }, DELIVERY);

    expect(read).toThrow(OutboxParkError);
    expect(read).toThrow('the order.placed delivery is malformed');
  });
});
