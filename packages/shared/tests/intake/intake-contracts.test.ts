import { describe, expect, it } from 'vitest';
import { DOMAIN_EVENT_NAMES } from '../../src/events/domain-event-names';
import { orderPlacedPayloadSchema } from '../../src/events/order-placed';
import {
  abandonedCheckoutAnsweredSchema,
  abandonedCheckoutBodySchema,
  ATTRIBUTION_FIELD_MAX,
  COMMUNE_ONS_MAX,
  INTAKE_API_ROUTES,
  liveBeaconBodySchema,
  orderQuoteUsedSchema,
  publicOrderAcceptedSchema,
  publicOrderDraftSchema,
  publicOrderSpooledSchema,
  visitorTrackBodySchema,
} from '../../src/intake';
import { validateOutboxPayload } from '../../src/outbox/payload';
import * as entryPoint from '../../src/index';

const DEVICE_ID = '3f1c2a4e-8b7d-4c6e-9f00-1a2b3c4d5e6f';

function draftInput(): Record<string, unknown> {
  return {
    quoteToken: 'qt1.payload.signature',
    stopdesk: false,
    deviceId: DEVICE_ID,
    pageMs: 42_000,
    formMs: 18_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Amina B.', phone: '0551234567', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '12', quantity: 2 }],
  };
}

function acceptedAnswer(): Record<string, unknown> {
  return {
    id: 'ord_opaque_1',
    status: 'pending',
    total: 9100,
    shippingPrice: 600,
    subtotal: 9000,
    discountTotal: 500,
    discounts: [{ offerId: '7300000000000000001', amount: 500, code: 'SALE10' }],
    orderClient: { name: 'Amina B.', phone: '+213551234567', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '12', quantity: 2, unitPrice: 4500, totalPrice: 9000 }],
    track: '#00000001',
  };
}

function abandonedInput(): Record<string, unknown> {
  return {
    deviceId: DEVICE_ID,
    stopdesk: true,
    orderClient: { name: 'Amina B.', phone: '0555 12 34 56', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '12', quantity: 1 }],
  };
}

describe('order draft', () => {
  it('draft keeps attribution and drops a client channel', () => {
    // Arrange
    const input = { ...draftInput(), channel: 'dashboard', attribution: { utmSource: ' facebook ', adId: '42' } };
    // Act
    const draft = publicOrderDraftSchema.parse(input);
    // Assert
    expect(draft).not.toHaveProperty('channel');
    expect(draft.attribution).toEqual({ utmSource: 'facebook', adId: '42' });
  });

  it('draft rejects an empty body', () => {
    expect(publicOrderDraftSchema.safeParse({}).success).toBe(false);
  });

  it('draft clips an attribution field past its limit instead of refusing the order', () => {
    // Arrange
    const tooLong = {
      ...draftInput(),
      attribution: { utmCampaign: 'c'.repeat(ATTRIBUTION_FIELD_MAX + 1), referrer: 'r'.repeat(260) },
    };
    // Act
    const draft = publicOrderDraftSchema.parse(tooLong);
    // Assert
    expect(draft.attribution).toEqual({
      utmCampaign: 'c'.repeat(ATTRIBUTION_FIELD_MAX),
      referrer: 'r'.repeat(ATTRIBUTION_FIELD_MAX),
    });
  });

  it('draft drops attribution that is not text instead of refusing the order', () => {
    // Arrange
    const odd = { ...draftInput(), attribution: { utmSource: 42, adId: '   ' } };
    const notAnObject = { ...draftInput(), attribution: 'utm_source=fb' };
    // Act
    const fieldDropped = publicOrderDraftSchema.parse(odd).attribution;
    const blockDropped = publicOrderDraftSchema.parse(notAnObject).attribution;
    // Assert
    expect(fieldDropped).toEqual({});
    expect(blockDropped).toBeUndefined();
  });

  it('draft accepts a missing turnstile token', () => {
    expect(publicOrderDraftSchema.parse(draftInput()).turnstileToken).toBeUndefined();
  });
});

describe('order answers', () => {
  it('accepted answer requires discounts, orderClient, orderItems and track', () => {
    // Arrange
    const required = ['discounts', 'orderClient', 'orderItems', 'track'];
    // Act
    const parsedWithout = required.map((key) => {
      const answer = Object.fromEntries(Object.entries(acceptedAnswer()).filter(([name]) => name !== key));
      return publicOrderAcceptedSchema.safeParse(answer).success;
    });
    // Assert
    expect(parsedWithout).toEqual([false, false, false, false]);
    expect(publicOrderAcceptedSchema.safeParse({ ...acceptedAnswer(), track: null }).success).toBe(true);
  });

  it('accepted answer drops the retired mock flag', () => {
    expect(publicOrderAcceptedSchema.parse({ ...acceptedAnswer(), mock: true })).not.toHaveProperty('mock');
  });

  it("never shows the buyer a merchant's custom status or label: the base status only (P4.S1)", () => {
    // Arrange: the only buyer surface naming an order's status today (no tracking page before P5)
    const staffOnly = { customStatus: { id: '9', name: 'Called twice', color: 'amber' }, customStatusId: '9' };

    // Act
    const shown = publicOrderAcceptedSchema.parse({ ...acceptedAnswer(), ...staffOnly });

    // Assert
    expect(shown).not.toHaveProperty('customStatus');
    expect(shown).not.toHaveProperty('customStatusId');
    expect(Object.keys(publicOrderAcceptedSchema.shape).filter((key) => /status|label/i.test(key))).toEqual(['status']);
  });

  it('reads the spooled and quote-used answers', () => {
    expect(publicOrderSpooledSchema.parse({ status: 'received' })).toEqual({ status: 'received' });
    expect(orderQuoteUsedSchema.safeParse({ code: 'QUOTE_USED' }).success).toBe(true);
  });
});

describe('capture bodies', () => {
  it('abandoned body requires name, phone, province and commune', () => {
    // Arrange
    const input = abandonedInput();
    const client = input['orderClient'] as Record<string, unknown>;
    // Act
    const withoutCommune = { ...input, orderClient: { ...client, townOns: undefined } };
    // Assert
    expect(abandonedCheckoutBodySchema.safeParse(withoutCommune).success).toBe(false);
    expect(abandonedCheckoutBodySchema.safeParse(input).success).toBe(true);
  });

  it('abandoned body refuses a commune code past the stored integer range', () => {
    // Arrange
    const input = abandonedInput();
    const client = input['orderClient'] as Record<string, unknown>;
    // Act
    const atMax = { ...input, orderClient: { ...client, townOns: String(COMMUNE_ONS_MAX) } };
    const past = { ...input, orderClient: { ...client, townOns: String(COMMUNE_ONS_MAX + 1) } };
    // Assert
    expect(abandonedCheckoutBodySchema.safeParse(atMax).success).toBe(true);
    expect(abandonedCheckoutBodySchema.safeParse(past).success).toBe(false);
  });

  it('abandoned answer says only abandoned: no row id, never converted (D3466)', () => {
    expect(abandonedCheckoutAnsweredSchema.parse({ status: 'abandoned', id: '1' })).toEqual({ status: 'abandoned' });
    expect(abandonedCheckoutAnsweredSchema.safeParse({ status: 'converted' }).success).toBe(false);
  });

  it('abandoned body normalises phone', () => {
    expect(abandonedCheckoutBodySchema.parse(abandonedInput()).orderClient.phone).toBe('+213555123456');
  });

  it('visitor and beacon bodies require a uuid device and a path', () => {
    expect(visitorTrackBodySchema.safeParse({ deviceId: DEVICE_ID, path: '/product/a' }).success).toBe(true);
    expect(liveBeaconBodySchema.safeParse({ deviceId: 'device-1', path: '/' }).success).toBe(false);
  });
});

describe('order placed event', () => {
  it('order placed payload has only scalar values', () => {
    // Arrange
    const input = {
      orderId: '41',
      orderNumber: '#00000001',
      storeId: '7300000000000000009',
      total: 9100,
      itemCount: 2,
      channel: 'storefront',
      quoteHash: 'a'.repeat(64),
    };
    // Act
    const payload = orderPlacedPayloadSchema.parse(input);
    // Assert
    const kinds = Object.values(payload).map((value) => typeof value);
    expect(kinds.every((kind) => ['string', 'number', 'boolean'].includes(kind))).toBe(true);
    expect(validateOutboxPayload(payload)).toEqual(input);
    expect(DOMAIN_EVENT_NAMES.OrderPlaced).toBe('order.placed');
  });
});

describe('routes and compatibility', () => {
  it('names the signed intake routes under /store', () => {
    expect(Object.values(INTAKE_API_ROUTES).every((path) => path.startsWith('/store/'))).toBe(true);
    expect(INTAKE_API_ROUTES.orders).toBe('/store/orders');
  });

  it('exports the intake contracts from the package entry point', () => {
    // Arrange
    const names = [
      'INTAKE_API_ROUTES',
      'INTAKE_HOLD_REASONS',
      'INTAKE_SIGNAL_FLAGS',
      'ORDER_CHANNELS',
      'QUOTE_USED_CODE',
    ];
    const schemas = ['publicOrderSpooledSchema', 'orderQuoteUsedSchema', 'abandonedCheckoutBodySchema'];
    const more = ['abandonedCheckoutAnsweredSchema', 'visitorTrackBodySchema', 'liveBeaconBodySchema'];
    // Act
    const missing = [...names, ...schemas, ...more, 'orderPlacedPayloadSchema'].filter((name) => !(name in entryPoint));
    // Assert
    expect(missing).toEqual([]);
    expect(entryPoint.publicOrderDraftSchema).toBe(publicOrderDraftSchema);
  });
});
