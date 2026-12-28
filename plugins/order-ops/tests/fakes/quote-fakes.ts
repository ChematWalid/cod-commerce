import type { Quote, QuoteLine } from '@cod/shared';

/** A priced line of `quantity` units of `variantId` at `unitPrice`. */
export const aQuoteLine = (variantId: string, quantity: number, unitPrice: number, over: Partial<QuoteLine> = {}) => ({
  key: `${variantId}:${String(quantity)}`,
  productId: `7${variantId}`,
  variantId,
  quantity,
  originalPrice: unitPrice,
  unitPrice,
  totalPrice: unitPrice * quantity,
  discounts: [],
  ...over,
});

/** A quote of `lines` with `shipping` and `discountTotal` of order discounts: `total` follows (D2415). */
export function aQuote(lines: readonly QuoteLine[], shipping: number, discountTotal = 0): Quote {
  const subtotal = lines.reduce((sum, line) => sum + line.totalPrice, 0);
  return {
    currency: 'DZD',
    lines: [...lines],
    discounts: [],
    subtotal,
    discountTotal,
    delivery: {
      resolved: true,
      fee: shipping,
      overweightFee: 0,
      waived: false,
      price: shipping,
      freeShipping: false,
      speed: null,
    },
    total: subtotal - discountTotal + shipping,
    savings: 0,
    nudge: null,
    applied: [],
    skipped: [],
    rejectedCodes: [],
    rejectedAddons: [],
    suggestions: [],
    quoteToken: null,
    expiresAt: null,
    available: true,
    orderPricingMode: 'quote',
    unavailableVariantIds: [],
    packProblems: [],
  };
}
