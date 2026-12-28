import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS, SPAM_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { errorMessageIdOf, SpamApiError } from '../../dashboard/model/errors';
import { ALL_STORES, devicesQueryOf, heldFilterOf, INITIAL_HELD_STATE } from '../../dashboard/model/held-list-state';
import { deviceLabelOf, reasonChipsOf } from '../../dashboard/model/held-view';

const DEVICE = {
  key: '9b2f4c1e-0f6a-4c55-8f0e-2d3c4b5a6978',
  os: 'Windows',
  browser: 'Chrome',
  inApp: 'browser',
  deviceType: 'desktop',
  submissions24h: 4,
  phones24h: 3,
  wilayas24h: 2,
};

describe('held screen view model', () => {
  it('reads each reason as a chip whose placeholders take the reason params', () => {
    // Arrange
    const reasons = [{ code: 'TEST_ORDER' as const }, { code: 'JUNK_PHONE' as const, params: { distinctDigits: 1 } }];

    // Act
    const chips = reasonChipsOf(reasons);

    // Assert
    expect(chips).toEqual([
      { code: 'TEST_ORDER', messageId: 'spam.reason-test-order', values: {} },
      { code: 'JUNK_PHONE', messageId: 'spam.reason-junk-phone', values: { distinctDigits: 1 } },
    ]);
  });

  it('names a device by os, browser and form, and an in-app browser only when there is one', () => {
    // Act
    const plain = deviceLabelOf(DEVICE);
    const inApp = deviceLabelOf({ ...DEVICE, os: 'other', inApp: 'facebook', deviceType: 'mobile' });

    // Assert
    expect(plain).toEqual({ os: 'Windows', browser: 'Chrome', inApp: null, typeMessageId: 'spam.device-desktop' });
    expect(inApp).toEqual({ os: null, browser: 'Chrome', inApp: 'facebook', typeMessageId: 'spam.device-mobile' });
  });

  it('sends only the filters set: all stores and a blank search name none', () => {
    // Act
    const initial = heldFilterOf({ ...INITIAL_HELD_STATE, search: '   ' });
    const narrowed = heldFilterOf({ view: 'list', storeId: 'st_1', search: ' Ali ', deviceKey: DEVICE.key });

    // Assert
    expect(initial).toEqual({ storeId: undefined, deviceKey: undefined, search: undefined });
    expect(narrowed).toEqual({ storeId: 'st_1', deviceKey: DEVICE.key, search: 'Ali' });
    expect(devicesQueryOf({ ...INITIAL_HELD_STATE, storeId: ALL_STORES })).toEqual({ storeId: undefined });
  });

  it('says why Not spam failed from the 409 reason, and what any other refusal means', () => {
    // Arrange
    const unavailable = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_UNAVAILABLE, 'delivery_unavailable');
    const tooLarge = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_UNAVAILABLE, 'too_many_units');
    const tooVaried = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_UNAVAILABLE, 'too_many_products');
    const handled = new SpamApiError(409, SPAM_ERROR_CODES.HOLD_ALREADY_HANDLED, undefined);
    const bareForbidden = new SpamApiError(403, undefined, undefined);

    // Act / Assert
    expect(errorMessageIdOf(unavailable)).toBe('spam.error-delivery-unavailable');
    expect(errorMessageIdOf(tooLarge)).toBe('spam.error-too-many-units');
    expect(errorMessageIdOf(tooVaried)).toBe('spam.error-too-many-products');
    expect(errorMessageIdOf(handled)).toBe('spam.error-already-handled');
    expect(errorMessageIdOf(bareForbidden)).toBe('spam.error-forbidden');
    expect(errorMessageIdOf(new SpamApiError(500, 'spam.internal', undefined))).toBe('spam.error-generic');
    expect(errorMessageIdOf(new Error('network'))).toBe('spam.error-generic');
  });
});

describe.each([
  ['spam.error-too-many-units', MAX_ORDER_UNITS],
  ['spam.error-too-many-products', MAX_ORDER_PACKED_PRODUCTS],
])('the message %s of a held order that is too large', (id, limit) => {
  it.each(['en', 'ar'])('names the limit in %s', (language) => {
    // Act
    const catalogue = readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

    // Assert
    expect(catalogue.split(`msgid "${id}"`)[1]?.split('msgid')[0]).toContain(String(limit));
  });
});
