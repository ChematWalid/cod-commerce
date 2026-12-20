import { describe, expect, it } from 'vitest';
import {
  customerBannedPayloadSchema,
  INTAKE_HOLD_REASONS,
  isOutboxTopic,
  maskPhone,
  orderBanBodySchema,
  publicOrderDraftSchema,
  SPAM_ERROR_CODES,
  SPAM_HOLD_REASONS,
  spamDailySummaryPayloadSchema,
  spamSettingsInputSchema,
  validateOutboxPayload,
} from '../../src';

const DEVICE_KEY = '3f1c2a4e-8b7d-4c6e-9f00-1a2b3c4d5e6f';

describe('phone mask (D4510)', () => {
  it('shows the first four and last two national digits', () => {
    expect(maskPhone('+213555123411')).toBe('0555 •• •• 11');
  });

  it('keeps only the last two digits of a number from another country', () => {
    expect(maskPhone('+33612345678')).toBe('•• •• 78');
  });
});

describe('spam reasons (D4504)', () => {
  it('adds the five spam reasons to the intake hold reasons', () => {
    expect(INTAKE_HOLD_REASONS).toEqual(expect.arrayContaining([...SPAM_HOLD_REASONS]));
    expect([...SPAM_HOLD_REASONS]).toEqual(['TEST_ORDER', 'JUNK_PHONE', 'DEVICE_VELOCITY', 'PHONE_VELOCITY', 'RULE']);
  });
});

describe('spam rule errors (D4600)', () => {
  it('names the full and not-found refusals', () => {
    expect(SPAM_ERROR_CODES.RULES_FULL).toBe('spam.rules-full');
    expect(SPAM_ERROR_CODES.RULE_NOT_FOUND).toBe('spam.rule-not-found');
  });
});

describe('spam events (D4511)', () => {
  it('registers the spam topics and device.trusted in the outbox', () => {
    for (const topic of ['customer.banned', 'customer.unbanned', 'spam.daily-summary', 'device.trusted']) {
      expect(isOutboxTopic(topic)).toBe(true);
    }
  });

  it('accepts a phone ban payload the outbox stores', () => {
    // Arrange
    const payload = { blockId: '7300000000000000001', phone: '+213551234567', deviceKey: null, reason: 'fake_orders' };
    // Act
    const parsed = customerBannedPayloadSchema.parse(payload);
    // Assert
    expect(validateOutboxPayload(parsed)).toEqual(payload);
  });

  it('refuses a ban payload naming both or neither a phone and a device', () => {
    const base = { blockId: '7300000000000000001', reason: 'other' };
    expect(customerBannedPayloadSchema.safeParse({ ...base, phone: null, deviceKey: null }).success).toBe(false);
    expect(
      customerBannedPayloadSchema.safeParse({ ...base, phone: '+213551234567', deviceKey: DEVICE_KEY }).success,
    ).toBe(false);
  });

  it('accepts a daily summary per store and local day', () => {
    const payload = { storeId: '7300000000000000002', day: '2026-12-04', heldCount: 3 };
    expect(validateOutboxPayload(spamDailySummaryPayloadSchema.parse(payload))).toEqual(payload);
  });
});

describe('spam request bodies', () => {
  it('reads a ban by phone typed at home as E.164', () => {
    expect(orderBanBodySchema.parse({ phone: '0551234567', reason: 'fake_orders' })).toEqual({
      phone: '+213551234567',
      reason: 'fake_orders',
    });
  });

  it('refuses a ban naming both a phone and a device, or a reason outside the list', () => {
    expect(orderBanBodySchema.safeParse({ phone: '0551234567', deviceKey: DEVICE_KEY, reason: 'other' }).success).toBe(
      false,
    );
    expect(orderBanBodySchema.safeParse({ deviceKey: DEVICE_KEY, reason: 'angry' }).success).toBe(false);
  });

  it('reads settings with a 24-hour summary time and an IANA timezone', () => {
    const settings = { level: 'strict', summaryEnabled: true, summaryTime: '20:00', timezone: 'Africa/Algiers' };
    expect(spamSettingsInputSchema.parse(settings)).toEqual(settings);
    expect(spamSettingsInputSchema.safeParse({ ...settings, summaryTime: '24:00' }).success).toBe(false);
    expect(spamSettingsInputSchema.safeParse({ ...settings, timezone: 'Mars/Base' }).success).toBe(false);
  });
});

describe('order draft userAgent (D4502)', () => {
  const draft = {
    quoteToken: 'qt1.payload.signature',
    stopdesk: true,
    deviceId: DEVICE_KEY,
    pageMs: 42_000,
    formMs: 18_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Amina B.', phone: '0551234567', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '12', quantity: 1 }],
  };

  it('keeps a user agent of at most 512 characters', () => {
    expect(publicOrderDraftSchema.parse({ ...draft, userAgent: 'Mozilla/5.0' }).userAgent).toBe('Mozilla/5.0');
  });

  it('drops a longer or unsafe user agent instead of refusing the order', () => {
    expect(publicOrderDraftSchema.parse({ ...draft, userAgent: 'x'.repeat(513) }).userAgent).toBeUndefined();
    expect(publicOrderDraftSchema.parse({ ...draft, userAgent: 'a\u0000b' }).userAgent).toBeUndefined();
  });
});
