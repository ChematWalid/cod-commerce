import { describe, expect, it } from 'vitest';
import {
  parcelEndCorrectedPayloadSchema,
  returnReversedPayloadSchema,
  returnMissingSettledPayloadSchema,
  returnStandingChangedPayloadSchema,
  validateOutboxPayload,
} from '../../src';

const corrected = {
  endId: '9223372036854775807',
  parcelId: '9223372036854775806',
  orderId: '7',
  codOrderId: '9223372036854775805',
  storeId: '9223372036854775804',
  carrierAccountId: '9223372036854775803',
  from: 'delivered',
  to: 'on_the_way',
  source: 'staff',
  endedAt: '2026-12-27T10:00:00.000Z',
  recordedAt: '2026-12-28T10:00:00.000Z',
};
const reversed = {
  returnId: '9223372036854775807',
  codOrderId: '9223372036854775805',
  storeId: '9223372036854775804',
  endId: '9223372036854775803',
  recordedAt: '2026-12-28T10:00:00.000Z',
};

describe('parcel.end_corrected', () => {
  it.each(['on_the_way', 'delivered', 'returned', 'lost'])('says that the parcel is %s after all', (to) => {
    const payload = validateOutboxPayload({ ...corrected, to });

    expect(parcelEndCorrectedPayloadSchema.parse(payload)).toEqual({ ...corrected, to });
  });

  it.each([
    ['a stage that is no end as the one voided', { from: 'in-transit' }],
    ['a stage of the carrier as the new one', { to: 'in-transit' }],
    ['no end', { endId: null }],
  ])('refuses %s', (_case, change) => {
    expect(parcelEndCorrectedPayloadSchema.safeParse({ ...corrected, ...change }).success).toBe(false);
  });
});

describe('return.reversed', () => {
  it.each([reversed.endId, null])('names the return and the corrected end %s', (endId) => {
    const payload = validateOutboxPayload({ ...reversed, endId });

    expect(returnReversedPayloadSchema.parse(payload)).toEqual({ ...reversed, endId });
  });

  it('refuses one that names no return', () => {
    expect(returnReversedPayloadSchema.safeParse({ ...reversed, returnId: null }).success).toBe(false);
  });
});

describe('return.standing_changed', () => {
  const { returnId, codOrderId, storeId } = reversed;

  it('names the return and its order', () => {
    const payload = validateOutboxPayload({ returnId, codOrderId, storeId });

    expect(returnStandingChangedPayloadSchema.parse(payload)).toEqual({ returnId, codOrderId, storeId });
  });

  it('refuses one that names no order', () => {
    expect(returnStandingChangedPayloadSchema.safeParse({ returnId, storeId }).success).toBe(false);
  });
});

describe('return.missing_settled', () => {
  const payload = {
    ...{ settlementId: '71', returnId: '61', codOrderId: '51', storeId: '5', variantId: '42' },
    recordedAt: '2026-12-29T10:00:00+01:00',
  };

  it('names the settlement, the return, its order and the variant', () => {
    expect(returnMissingSettledPayloadSchema.parse(validateOutboxPayload(payload))).toEqual(payload);
  });

  it.each(Object.keys(payload))('is refused without its %s', (field) => {
    expect(returnMissingSettledPayloadSchema.safeParse({ ...payload, [field]: undefined }).success).toBe(false);
  });
});
