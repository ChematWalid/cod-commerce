import { type HeldDevice, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { heldDraftOf, newIntakeHoldOf, searchedPhoneDigits } from '../../domain/intake-hold-record';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const DEVICE: HeldDevice = {
  key: aDraft().deviceId,
  os: 'android',
  browser: 'chrome',
  inApp: 'browser',
  deviceType: 'mobile',
  submissions24h: 3,
  phones24h: 2,
  wilayas24h: 1,
};

describe('the draft a hold keeps', () => {
  it('drops the Turnstile token (D3429) and the raw user agent (D4516), and keeps the rest', () => {
    // Arrange
    const draft = aDraft({ turnstileToken: 'XXXX.DUMMY.TOKEN', userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1' });

    // Act
    const held = heldDraftOf(draft);

    // Assert
    expect(Object.keys(held).sort()).toEqual(Object.keys(aDraft()).sort());
    expect(held).toEqual(aDraft());
  });
});

describe('a new hold (D3411, D4504)', () => {
  it('keeps the reason codes, the params of those that have them by code, and the device', () => {
    // Arrange
    const reasons = [{ code: 'TEST_ORDER' as const }, { code: 'JUNK_PHONE' as const, params: { distinctDigits: 1 } }];

    // Act
    const hold = newIntakeHoldOf({
      scope: SCOPE,
      quoteHash: 'a'.repeat(64),
      token: aVerifiedToken(),
      draft: aDraft(),
      reasons,
      device: DEVICE,
      signals: [],
      receivedAt: new Date('2026-12-01T10:00:00Z'),
    });

    // Assert
    expect(hold.reasons).toEqual(['TEST_ORDER', 'JUNK_PHONE']);
    expect(hold.reasonParams).toEqual({ JUNK_PHONE: { distinctDigits: 1 } });
    expect(hold.device).toEqual(DEVICE);
  });

  it('stores no params and no device for a screening hold', () => {
    // Act
    const hold = newIntakeHoldOf({
      scope: SCOPE,
      quoteHash: 'a'.repeat(64),
      token: aVerifiedToken(),
      draft: aDraft(),
      reasons: [{ code: 'RATE_LIMIT_IP' }],
      device: null,
      signals: [],
      receivedAt: new Date('2026-12-01T10:00:00Z'),
    });

    // Assert
    expect(hold.reasons).toEqual(['RATE_LIMIT_IP']);
    expect(hold.reasonParams).toBeNull();
    expect(hold.device).toBeNull();
  });
});

describe('the phone digits a held-order search names', () => {
  it.each(['00213555123456', '213555123456', '+213 555 12 34 56', '0555 12 34 56', '555123456'])(
    'reads %s as the digits after the prefix',
    (typed) => {
      expect(searchedPhoneDigits(typed)).toBe('555123456');
    },
  );
});
