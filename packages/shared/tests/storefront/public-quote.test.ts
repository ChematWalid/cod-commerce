import type { Quote } from '../../src/pricing/quote';
import { publicQuoteSchema } from '../../src/storefront/checkout';
import { describe, expect, it } from 'vitest';
import { toPublicQuote } from '../../src/storefront/public-quote';

const A_TOKEN = 'v1.payload.signature';

/** A priced cart holding every kind of refusal the engine answers, private ones included. */
function aQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    currency: 'DZD',
    lines: [
      {
        key: 'l1',
        productId: '3',
        variantId: '7',
        quantity: 2,
        originalPrice: 4_900,
        unitPrice: 4_410,
        totalPrice: 8_820,
        discounts: [{ offerId: '9001', kind: 'quantity', amount: 980 }],
      },
    ],
    discounts: [{ offerId: '9002', kind: 'order_discount', amount: 500, code: 'SAVE' }],
    subtotal: 8_820,
    discountTotal: 500,
    delivery: {
      resolved: true,
      fee: 800,
      overweightFee: 0,
      waived: false,
      price: 800,
      freeShipping: false,
      speed: null,
    },
    total: 9_120,
    savings: 1_480,
    nudge: { type: 'next_tier', offerId: '9001', units: 1, tierQuantity: 3, saving: 300 },
    applied: [{ offerId: '9001', kind: 'quantity', amount: 980 }],
    skipped: [
      { offerId: '9003', reason: 'no_tier_reached' },
      { offerId: '9004', reason: 'channel' },
      { offerId: '9005', reason: 'audience' },
      { offerId: '9006', reason: 'per_buyer_limit' },
      { offerId: '9007', reason: 'wilaya' },
    ],
    rejectedCodes: [
      { code: 'NOPE', reason: 'not_found' },
      { code: 'ONCE', reason: 'per_buyer_limit' },
      { code: 'FIRST', reason: 'not_eligible' },
    ],
    rejectedAddons: [],
    suggestions: [{ type: 'free_delivery', offerId: '9008', missing: { amount: 1_000 } }],
    quoteToken: A_TOKEN,
    expiresAt: '2026-11-28T10:15:00.000Z',
    available: true,
    orderPricingMode: 'quote',
    lineProblems: [],
    packProblems: [],
    ...overrides,
  };
}

describe('toPublicQuote (D3313)', () => {
  it('drops the skipped offers whose reason reveals a staff-only offer or a phone history', () => {
    // Arrange
    const quote = aQuote();

    // Act
    const projected = toPublicQuote(quote);

    // Assert
    expect(projected.skipped).toEqual([
      { offerId: '9003', reason: 'no_tier_reached' },
      { offerId: '9007', reason: 'wilaya' },
    ]);
  });

  it('reads a per-buyer code refusal as not eligible, like any other ineligible buyer', () => {
    // Arrange
    const quote = aQuote();

    // Act
    const projected = toPublicQuote(quote);

    // Assert
    expect(projected.rejectedCodes).toEqual([
      { code: 'NOPE', reason: 'not_found' },
      { code: 'ONCE', reason: 'not_eligible' },
      { code: 'FIRST', reason: 'not_eligible' },
    ]);
  });

  it('leaves every money field, the lines and the token untouched', () => {
    // Arrange
    const quote = aQuote();

    // Act
    const projected = toPublicQuote(quote);

    // Assert
    expect({ ...projected, skipped: quote.skipped, rejectedCodes: quote.rejectedCodes }).toEqual(quote);
    expect(projected.quoteToken).toBe(A_TOKEN);
  });

  it('answers a quote the public contract accepts, so no private reason can leave the server', () => {
    // Arrange
    const quote = aQuote();

    // Act
    const projected = toPublicQuote(quote);

    // Assert
    expect(publicQuoteSchema.safeParse(projected).success).toBe(true);
    expect(publicQuoteSchema.safeParse(quote).success).toBe(false);
  });

  it('keeps an unavailable quote without a token as it is', () => {
    // Arrange
    const lineProblems = [{ variantId: '8', reason: 'sold-out' as const }];
    const quote = aQuote({ available: false, quoteToken: null, expiresAt: null, lineProblems });

    // Act
    const projected = toPublicQuote(quote);

    // Assert
    expect(projected).toMatchObject({ available: false, quoteToken: null, expiresAt: null });
    expect(projected.lineProblems).toEqual(lineProblems);
  });
});
