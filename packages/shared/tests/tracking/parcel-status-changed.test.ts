import { describe, expect, it } from 'vitest';
import { parcelStatusChangedPayloadSchema, validateOutboxPayload } from '../../src';

const moved = {
  orderId: '7',
  codOrderId: '9223372036854775807',
  storeId: '9223372036854775806',
  parcelId: '9223372036854775805',
  from: 'in-transit',
  to: 'delivered',
  at: '2026-12-28T10:00:00.000Z',
  source: 'carrier',
};
const endId = '9223372036854775804';

describe('parcel.status_changed', () => {
  it.each([endId, null])('carries the end %s', (value) => {
    const payload = validateOutboxPayload({ ...moved, endId: value });

    expect(parcelStatusChangedPayloadSchema.parse(payload).endId).toBe(value);
  });

  it('reads an event queued before ends had ids as one without', () => {
    expect(parcelStatusChangedPayloadSchema.parse(moved).endId).toBeNull();
  });

  it('takes a lost parcel, but no stage we do not know', () => {
    expect(parcelStatusChangedPayloadSchema.parse({ ...moved, to: 'lost' }).to).toBe('lost');
    expect(parcelStatusChangedPayloadSchema.safeParse({ ...moved, to: 'gone' }).success).toBe(false);
  });

  it.each([12, '', 'end-1'])('refuses %j as the id of an end', (value) => {
    expect(parcelStatusChangedPayloadSchema.safeParse({ ...moved, endId: value }).success).toBe(false);
  });
});
