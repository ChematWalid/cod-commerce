import {
  ATTRIBUTION_FIELD_MAX,
  BUYER_ADDRESS_MAX,
  BUYER_NAME_MAX,
  BUYER_NOTE_MAX,
  FBP_MAX_LENGTH,
  MAX_ADDON_PIECES,
  MAX_CODE_INPUT_LENGTH,
  MAX_ORDER_PACKED_PRODUCTS,
  MAX_ORDER_UNITS,
  MAX_QUOTE_ADDONS,
  MAX_QUOTE_CODES,
  MAX_QUOTE_LINES,
  MAX_QUOTE_TOKEN_LENGTH,
  MAX_SENT_PACKED_PRODUCTS,
  MONEY_MAX_DZD,
  ORDER_TIMING_MAX_MS,
  publicOrderDraftSchema,
  TURNSTILE_TOKEN_MAX,
  USER_AGENT_MAX_LENGTH,
} from '@cod/shared';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { RELAY_BODY_LIMIT_BYTES } from '../../src/store-api/constants';
import { handleStoreApiPost, type StoreApiDeps } from '../../src/store-api/handle-store-api';
import type { NormalizedHost } from '../../src/tenancy/host';

const WIDEST_ORDER_BYTES = 53_588;
const HOST = 'a.localhost';
const THREE_BYTES = '\u20ac';
const FOUR_BYTES = '\u{1f9e6}';
const times = <T>(count: number, of: (index: number) => T): T[] => Array.from({ length: count }, (_, i) => of(i));

const SENT_TWICE = MAX_SENT_PACKED_PRODUCTS / MAX_ORDER_PACKED_PRODUCTS;
const PER_LINE = MAX_SENT_PACKED_PRODUCTS / MAX_QUOTE_LINES;
const orderItems = times(MAX_QUOTE_LINES, (index) => ({
  variantId: String(2_147_483_600 + Math.floor(index / SENT_TWICE)),
  quantity: 1,
  contents: times(PER_LINE, (packed) => ({ variantId: String(2_147_483_600 + packed), quantity: 10 })),
}));
const landing = FOUR_BYTES.repeat(ATTRIBUTION_FIELD_MAX);

const widestOrder = {
  quoteToken: 'q'.repeat(MAX_QUOTE_TOKEN_LENGTH),
  stopdesk: false,
  codes: times(MAX_QUOTE_CODES, () => THREE_BYTES.repeat(MAX_CODE_INPUT_LENGTH)),
  addons: times(MAX_QUOTE_ADDONS, () => ({
    offerId: '9223372036854775807',
    variantId: '2147483647',
    quantity: MAX_ADDON_PIECES,
  })),
  deviceId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  pageMs: ORDER_TIMING_MAX_MS,
  formMs: ORDER_TIMING_MAX_MS,
  fbp: THREE_BYTES.repeat(FBP_MAX_LENGTH),
  overweightFeeShown: MONEY_MAX_DZD,
  orderClient: {
    name: THREE_BYTES.repeat(BUYER_NAME_MAX),
    phone: '+213555123456',
    provinceCode: '16',
    townOns: '9'.repeat(16),
    address: THREE_BYTES.repeat(BUYER_ADDRESS_MAX),
    note: THREE_BYTES.repeat(BUYER_NOTE_MAX),
  },
  orderItems,
  attribution: {
    utmSource: landing,
    utmMedium: landing,
    utmCampaign: landing,
    utmContent: landing,
    utmTerm: landing,
    referrer: landing,
    adId: landing,
  },
  turnstileToken: 't'.repeat(TURNSTILE_TOKEN_MAX),
  userAgent: 'u'.repeat(USER_AGENT_MAX_LENGTH),
};

describe('the widest order whose cart gets a price', () => {
  it('fits the relay with the longest token and buyer, add-ons and codes, and fills its limit to the last KB', async () => {
    // Arrange
    const body = JSON.stringify(widestOrder);
    const bytes = new TextEncoder().encode(body).length;
    const fetchUpstream = vi.fn<StoreApiDeps['fetchUpstream']>(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    );
    const request = new NextRequest(`http://${HOST}:3001/api/store/orders`, {
      method: 'POST',
      headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json' },
      body,
    });
    // Act
    await handleStoreApiPost(request, ['orders'], {
      fetchUpstream,
      resolveStore: () =>
        Promise.resolve({
          storeId: '1001',
          businessId: '1',
          name: 'Store A',
          logo: null,
          defaultLocale: 'ar',
          primaryHost: HOST as NormalizedHost,
          status: 'active',
        }),
      loadProvinces: vi.fn(),
      trustEdgeIp: () => false,
    });
    // Assert
    expect(publicOrderDraftSchema.safeParse(widestOrder).error).toBeUndefined();
    expect(orderItems.reduce((sum, line) => sum + 1 + line.contents.length * 10, 0)).toBeLessThanOrEqual(
      MAX_ORDER_UNITS,
    );
    expect(fetchUpstream).toHaveBeenCalledOnce();
    expect(bytes).toBe(WIDEST_ORDER_BYTES);
    expect(RELAY_BODY_LIMIT_BYTES - bytes).toBeLessThan(1024);
  });
});
