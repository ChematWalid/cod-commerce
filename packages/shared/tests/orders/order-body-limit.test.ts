import { describe, expect, it } from 'vitest';
import {
  BUYER_ADDRESS_MAX,
  BUYER_NAME_MAX,
  BUYER_NOTE_MAX,
  carriesOrderLines,
  createOrderRequestSchema,
  exchangeOrderBodySchema,
  MAX_CODE_INPUT_LENGTH,
  MAX_ORDER_UNITS,
  MAX_QUOTE_CODES,
  MAX_QUOTE_LINES,
  MAX_QUOTE_TOKEN_LENGTH,
  MONEY_MAX_DZD,
  ORDER_BODY_LIMIT_BYTES,
  orderEditInputSchema,
  publicOrderDraftSchema,
  RETURN_ITEMS_MAX,
  TURNSTILE_TOKEN_MAX,
} from '../../src';
import { ATTRIBUTION_FIELD_MAX } from '../../src/intake/constants';

const WIDE = '\u20ac';
const SNOWFLAKE = '9223372036854775807';
const bytesOf = (body: unknown): number => new TextEncoder().encode(JSON.stringify(body)).length;
const times = <T>(count: number, of: (index: number) => T): T[] => Array.from({ length: count }, (_, i) => of(i));

const PACKED_PER_LINE = MAX_ORDER_UNITS / MAX_QUOTE_LINES - 1;
const lines = times(MAX_QUOTE_LINES, () => ({
  variantId: '2147483647',
  quantity: 1,
  contents: times(PACKED_PER_LINE, (index) => ({ variantId: String(2_147_483_000 + index), quantity: 1 })),
}));
const dashboardLines = lines.map((line) => ({ ...line, productId: '2147483647' }));
const buyer = {
  name: WIDE.repeat(BUYER_NAME_MAX),
  phone: '+213555123456',
  address: WIDE.repeat(BUYER_ADDRESS_MAX),
  note: WIDE.repeat(BUYER_NOTE_MAX),
};
const dashboardBuyer = { ...buyer, wilayaCode: '16', communeOns: '9'.repeat(16), deliveryType: 'stopdesk' };
const utm = WIDE.repeat(ATTRIBUTION_FIELD_MAX);

const draft = {
  quoteToken: 'q'.repeat(MAX_QUOTE_TOKEN_LENGTH),
  stopdesk: false,
  codes: times(MAX_QUOTE_CODES, () => WIDE.repeat(MAX_CODE_INPUT_LENGTH)),
  deviceId: '00000000-0000-4000-8000-000000000000',
  pageMs: 86_400_000,
  formMs: 86_400_000,
  fbp: WIDE.repeat(128),
  overweightFeeShown: MONEY_MAX_DZD,
  orderClient: { ...buyer, provinceCode: '16', townOns: '9'.repeat(16) },
  orderItems: lines,
  attribution: {
    utmSource: utm,
    utmMedium: utm,
    utmCampaign: utm,
    utmContent: utm,
    utmTerm: utm,
    referrer: utm,
    adId: utm,
  },
  turnstileToken: 't'.repeat(TURNSTILE_TOKEN_MAX),
  userAgent: WIDE.repeat(512),
};
const created = { storeId: SNOWFLAKE, orderClient: dashboardBuyer, orderItems: dashboardLines };
const exchange = {
  orderClient: dashboardBuyer,
  orderItems: dashboardLines,
  returned: times(RETURN_ITEMS_MAX, (index) => ({
    itemId: `${String(9_000_000_000_000_000 + index)}000`,
    quantity: 999,
  })),
  total: MONEY_MAX_DZD,
  credit: MONEY_MAX_DZD,
};
const edit = {
  lines: dashboardLines,
  removeAddonOfferIds: times(MAX_QUOTE_LINES, () => SNOWFLAKE),
  client: dashboardBuyer,
  shippingPrice: MONEY_MAX_DZD,
  shippingPriceSource: 'manual',
  expectedTotal: MONEY_MAX_DZD,
};

describe('ORDER_BODY_LIMIT_BYTES', () => {
  it.each([
    ['a storefront order with its token', publicOrderDraftSchema, draft],
    ['a new order', createOrderRequestSchema, { ...created, expectedTotal: MONEY_MAX_DZD }],
    ['an exchange', exchangeOrderBodySchema, exchange],
    ['an edit', orderEditInputSchema, edit],
  ])('holds the widest body of %s: as many variants as an order has units', (_name, schema, body) => {
    expect(schema.safeParse(body).error).toBeUndefined();
    expect(bytesOf(body)).toBeLessThanOrEqual(ORDER_BODY_LIMIT_BYTES);
  });

  it('leaves little beyond the widest body', () => {
    expect(ORDER_BODY_LIMIT_BYTES - bytesOf(draft)).toBeLessThan(8_192);
  });
});

describe('carriesOrderLines', () => {
  it.each([
    '/store/cart-quote',
    '/store/orders',
    '/store/abandoned-checkouts',
    '/orders',
    '/orders/quote',
    '/orders/1001/duplicate',
    '/orders/1001/edit',
    '/orders/1001/edit-preview',
    '/orders/1001/reprice-preview',
    '/orders/1001/exchange-quote',
    '/orders/1001/exchange',
    '/orders/quote?x=1',
  ])('knows %s', (url) => {
    expect(carriesOrderLines(url)).toBe(true);
  });

  it.each([
    '/store/live/beacon',
    '/store/orders/1',
    '/orders/1001',
    '/orders/bulk',
    '/orders/1001/comments',
    '/orders/1/2/edit',
    '/auth/login',
    '/auth/login?next=/orders/quote',
    '/admin-api',
  ])('leaves %s at the ordinary limit', (url) => {
    expect(carriesOrderLines(url)).toBe(false);
  });
});
