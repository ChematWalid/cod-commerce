import type { PublicOrderDraft, Quote } from '@cod/shared';
import type { VerifiedQuoteToken } from '../../domain/intake';

/** A priced, orderable quote of one line; `overrides` change any field. */
export function aQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    currency: 'DZD',
    lines: [
      {
        key: 'l1',
        productId: '3',
        variantId: '7',
        quantity: 1,
        originalPrice: 3_500,
        unitPrice: 3_500,
        totalPrice: 3_500,
        discounts: [],
      },
    ],
    discounts: [],
    subtotal: 3_500,
    discountTotal: 0,
    delivery: {
      resolved: true,
      fee: 500,
      overweightFee: 0,
      waived: false,
      price: 500,
      freeShipping: false,
      speed: null,
    },
    total: 4_000,
    savings: 0,
    nudge: null,
    applied: [],
    skipped: [],
    rejectedCodes: [],
    rejectedAddons: [],
    suggestions: [],
    quoteToken: 'v1.payload.signature',
    expiresAt: '2026-11-28T12:15:00.000Z',
    available: true,
    orderPricingMode: 'quote',
    unavailableVariantIds: [],
    packProblems: [],
    ...overrides,
  };
}

/** What a verified token of {@link aQuote} commits to. */
export function aVerifiedToken(overrides: Partial<VerifiedQuoteToken> = {}): VerifiedQuoteToken {
  return {
    total: 4_000,
    shipping: 500,
    lines: [{ variantId: '7', quantity: 1, unitPrice: 3_500, originalPrice: 3_500, offerIds: [] }],
    addons: [],
    discounts: [],
    applied: [],
    historyPriced: false,
    delivery: 'resolved',
    ...overrides,
  };
}

/** A parsed draft for {@link aQuote}'s cart. */
export function aDraft(overrides: Partial<PublicOrderDraft> = {}): PublicOrderDraft {
  return {
    quoteToken: 'v1.payload.signature',
    stopdesk: false,
    codes: [],
    deviceId: '0b7f3c1e-6a2d-4f5b-9c8e-1d2a3b4c5d6e',
    pageMs: 12_000,
    formMs: 8_000,
    overweightFeeShown: 0,
    orderClient: { name: 'Amina', phone: '+213555123456', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '7', quantity: 1 }],
    ...overrides,
  };
}
