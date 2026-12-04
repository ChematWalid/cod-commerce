import { describe, expect, it } from 'vitest';
import {
  DOMAIN_EVENT_NAMES,
  OUTBOX_TOPICS,
  deviceTrustedPayloadSchema,
  orderConfirmedPayloadSchema,
  orderStatusChangedPayloadSchema,
  validateOutboxPayload,
} from '../../src/index';

const AT = '2026-12-04T10:00:00.000Z';
const statusChanged = {
  orderId: '17',
  codOrderId: '1234567890123',
  storeId: '9876543210',
  from: 'Pending',
  to: 'Confirmed',
  at: AT,
  actorKind: 'staff',
};
const confirmed = { orderId: '17', codOrderId: '1234567890123', storeId: '9876543210', confirmedAt: AT };
const trusted = {
  codOrderId: '1234567890123',
  storeId: '9876543210',
  deviceId: 'c0a8012e-7d1f-4b6a-9f00-123456789abc',
};

describe('order status event payloads', () => {
  it.each([
    ['status changed', orderStatusChangedPayloadSchema, statusChanged],
    ['confirmed', orderConfirmedPayloadSchema, confirmed],
    ['device trusted', deviceTrustedPayloadSchema, trusted],
  ] as const)('a %s payload parses and passes the outbox check', (_name, schema, payload) => {
    const parsed = schema.parse(payload);

    expect(validateOutboxPayload(parsed)).toEqual(payload);
  });

  it('is strict: an extra key is refused', () => {
    expect(orderStatusChangedPayloadSchema.safeParse({ ...statusChanged, note: 'x' }).success).toBe(false);
    expect(orderConfirmedPayloadSchema.safeParse({ ...confirmed, total: 1 }).success).toBe(false);
  });

  it('refuses an unknown state, actor kind or a missing device', () => {
    expect(orderStatusChangedPayloadSchema.safeParse({ ...statusChanged, to: 'Lost' }).success).toBe(false);
    expect(orderStatusChangedPayloadSchema.safeParse({ ...statusChanged, actorKind: 'robot' }).success).toBe(false);
    expect(deviceTrustedPayloadSchema.safeParse({ ...trusted, deviceId: null }).success).toBe(false);
  });
});

describe('order status names and topics (D4104)', () => {
  it('names order moves by their outbox topics only, so no second name can drift from them', () => {
    expect(DOMAIN_EVENT_NAMES).not.toHaveProperty('OrderStatusChanged');
    expect(DOMAIN_EVENT_NAMES).not.toHaveProperty('OrderConfirmed');
    expect(DOMAIN_EVENT_NAMES.DeviceTrusted).toBe('device.trusted');
  });

  it('registers the outbox topics', () => {
    expect(OUTBOX_TOPICS).toEqual(
      expect.arrayContaining([
        'order.status_changed',
        'order.confirmed',
        'order.canceled',
        'order.scheduled',
        'order.restored',
        'device.trusted',
      ]),
    );
  });
});
