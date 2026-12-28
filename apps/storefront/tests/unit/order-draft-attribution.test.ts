import { publicOrderDraftSchema, publicQuoteSchema, type StorefrontCartQuoteBodyInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ATTRIBUTION_STORAGE_KEY } from '../../src/checkout/constants';
import { sessionAttribution } from '../../src/checkout/attribution';
import type { FormValues } from '../../src/checkout/form-state';
import { buildOrderDraft } from '../../src/checkout/order-draft';
import { publicQuoteFixture } from '../support/storefront-fixtures';

const DEVICE_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const VALUES: FormValues = {
  name: 'Test Buyer',
  phone: '0555123456',
  address: '',
  note: '',
  provinceCode: '16',
  commune: { townOns: '1601', isStopdesk: true, isHomeDelivery: true },
  deliveryType: 'home',
};
const BODY: StorefrontCartQuoteBodyInput = {
  lines: [{ variantId: '6001', quantity: 1 }],
  destination: { provinceCode: '16', townOns: '1601', stopdesk: false },
  phone: '+213555123456',
  codes: [],
};

function memoryStorage() {
  const items = new Map<string, string>();
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: items.set.bind(items) };
}

const LANDING = {
  href: 'https://demo.localhost/product/scarf?utm_source=facebook&utm_medium=cpc&utm_campaign=sale&fbclid=AbC-1',
  referrer: 'https://m.facebook.com/',
};

describe('the lines of an order draft', () => {
  it('carry what is in each pack, as the quote was asked', () => {
    const contents = [{ variantId: '71', quantity: 2 }];
    const body = { ...BODY, lines: [...BODY.lines, { variantId: '6002', quantity: 1, contents }] };

    const draft = buildOrderDraft(VALUES, body, publicQuoteFixture(), { deviceId: DEVICE_ID, pageMs: 0, formMs: 0 });

    expect(draft?.orderItems).toEqual(body.lines);
  });
});

describe('order draft attribution', () => {
  it('draft carries utm attribution from the landing URL', () => {
    // Arrange
    const storage = memoryStorage();
    const attribution = sessionAttribution(storage, LANDING);
    // Act
    const draft = buildOrderDraft(VALUES, BODY, publicQuoteSchema.parse(publicQuoteFixture()), {
      deviceId: DEVICE_ID,
      pageMs: 1000,
      formMs: 500,
      attribution,
    });
    // Assert
    expect(publicOrderDraftSchema.parse(draft).attribution).toEqual({
      utmSource: 'facebook',
      utmMedium: 'cpc',
      utmCampaign: 'sale',
      referrer: 'https://m.facebook.com/',
      adId: 'AbC-1',
    });
  });

  it('clips every field of a landing to what the server keeps, so a long URL never outgrows the order', () => {
    // Arrange
    const long = 'x'.repeat(5_000);
    const href = `https://demo.localhost/?utm_source=${long}&utm_medium=${long}&fbclid=${long}`;
    // Act
    const attribution = sessionAttribution(memoryStorage(), { href, referrer: `https://a.example/${long}` });
    // Assert
    expect(Object.values(attribution ?? {}).map((value) => value.length)).toEqual([200, 200, 200, 200]);
  });

  it('keeps the landing attribution for the whole session', () => {
    // Arrange
    const storage = memoryStorage();
    sessionAttribution(storage, LANDING);
    // Act
    const later = sessionAttribution(storage, { href: 'https://demo.localhost/checkout?utm_source=x', referrer: '' });
    // Assert
    expect(later).toMatchObject({ utmSource: 'facebook' });
    expect(storage.items.has(ATTRIBUTION_STORAGE_KEY)).toBe(true);
  });

  it('records a landing without attribution, so a later page is not read as the landing', () => {
    const storage = memoryStorage();
    expect(sessionAttribution(storage, { href: 'https://demo.localhost/', referrer: '' })).toBeUndefined();
    expect(sessionAttribution(storage, { href: 'https://demo.localhost/?utm_source=x', referrer: '' })).toBeUndefined();
  });

  it("drops the store's own pages as a referrer", () => {
    const storage = memoryStorage();
    const attribution = sessionAttribution(storage, {
      href: 'https://demo.localhost/product/scarf',
      referrer: 'https://demo.localhost/',
    });
    expect(attribution).toBeUndefined();
  });

  it('reads the attribution without a storage, never saving it', () => {
    expect(sessionAttribution(null, LANDING)).toMatchObject({ utmSource: 'facebook' });
  });

  it('reads a stored value another script wrote as no attribution', () => {
    const storage = memoryStorage();
    storage.setItem(ATTRIBUTION_STORAGE_KEY, '{"utmSource":');
    expect(sessionAttribution(storage, LANDING)).toBeUndefined();
  });
});
