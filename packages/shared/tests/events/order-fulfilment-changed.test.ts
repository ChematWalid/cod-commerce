import { describe, expect, it } from 'vitest';
import {
  DOMAIN_EVENT_NAMES,
  isOutboxTopic,
  orderFulfilmentChangedPayloadSchema,
  validateOutboxPayload,
} from '../../src';

const changed = {
  orderId: '7',
  codOrderId: '9223372036854775807',
  storeId: '9223372036854775806',
  fulfilmentId: '8',
  to: 'left',
  at: '2026-12-28T10:00:00.000Z',
};

describe('order.fulfilment_changed', () => {
  it('is the outbox topic of the domain event', () => {
    expect(isOutboxTopic(DOMAIN_EVENT_NAMES.OrderFulfilmentChanged)).toBe(true);
  });

  it.each(['left', 'back'])('says the goods %s', (to) => {
    const payload = validateOutboxPayload({ ...changed, to });

    expect(orderFulfilmentChangedPayloadSchema.parse(payload)).toEqual({ ...changed, to });
  });

  it('leaves out a field it does not know', () => {
    expect(orderFulfilmentChangedPayloadSchema.parse({ ...changed, ...{ reason: 'x' } })).toEqual(changed);
  });

  it.each([
    ['an unknown direction', { to: 'lost' }],
    ['a time that is not ISO', { at: 'today' }],
    ['a fulfilment id that is not a core id', { fulfilmentId: 'T_1' }],
  ])('refuses %s', (_label, change) => {
    expect(orderFulfilmentChangedPayloadSchema.safeParse({ ...changed, ...change }).success).toBe(false);
  });
});
