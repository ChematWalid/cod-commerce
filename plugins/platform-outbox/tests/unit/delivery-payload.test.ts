import { returnStandingChangedPayloadSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { payloadOf } from '../../domain/delivery-payload';
import { OutboxParkError } from '../../domain/errors';
import type { OutboxDelivery } from '../../domain/outbox-event';

const FACTS = { returnId: '7', codOrderId: '42', storeId: '5' };
const deliveryOf = (payload: OutboxDelivery['payload']): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5', aggregateId: '42' },
  ...{ topic: 'return.standing_changed', payload, attempt: 1 },
  ...{ consumer: 'test', idempotencyKey: '11:test' },
});

describe('what a delivery says', () => {
  it('is what the schema reads of its payload', () => {
    const delivery = deliveryOf({ ...FACTS, addedLater: true });

    expect(payloadOf(returnStandingChangedPayloadSchema, delivery)).toEqual(FACTS);
  });

  it('parks the delivery when it does not fit the schema, and names its topic', () => {
    const read = () => payloadOf(returnStandingChangedPayloadSchema, deliveryOf({ ...FACTS, returnId: 'x' }));

    expect(read).toThrow(OutboxParkError);
    expect(read).toThrow('the return.standing_changed delivery is malformed');
  });
});
