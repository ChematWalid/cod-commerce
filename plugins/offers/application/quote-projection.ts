import type { PackProblem, Quote } from '@cod/shared';
import type { PricedQuote } from '../domain/engine/priced-quote';
import type { OrderFields } from './order-change';

/** The engine's pricing of a cart and the variants the gate refused in it. */
export interface EvaluatedCart {
  readonly priced: PricedQuote;
  readonly unavailableVariantIds: readonly string[];
  readonly packProblems: readonly PackProblem[];
  /** The buyer's orders before the cart's order, as priced; null without a buyer. */
  readonly buyerOrdersBefore: number | null;
}

/** The quote without the engine's token parts (`tokenLines`, `tokenDiscounts`, `tokenUses`, `phoneUsed`). */
export function publicQuoteOf(priced: PricedQuote): Omit<Quote, 'quoteToken' | 'expiresAt'> {
  const { currency, lines, discounts, subtotal, discountTotal, delivery, total, savings, nudge } = priced;
  const { applied, skipped, rejectedCodes, rejectedAddons, suggestions, available } = priced;
  const { orderPricingMode, unavailableVariantIds, packProblems } = priced;
  return {
    ...{ currency, lines, discounts, subtotal, discountTotal, delivery, total, savings, nudge },
    ...{ applied, skipped, rejectedCodes, rejectedAddons, suggestions, available, orderPricingMode },
    ...{ unavailableVariantIds, packProblems },
  };
}

/** Whether every line of the cart can be sold as it was sent. */
export const isOrderable = ({ unavailableVariantIds, packProblems }: EvaluatedCart): boolean =>
  unavailableVariantIds.length === 0 && packProblems.length === 0;

/** The quote without a token; `available: false` with what was refused when a line cannot be sold. */
export function unsignedQuoteOf(cart: EvaluatedCart): Quote {
  const unsigned = { ...publicQuoteOf(cart.priced), quoteToken: null, expiresAt: null };
  if (isOrderable(cart)) return unsigned;
  const { unavailableVariantIds, packProblems } = cart;
  return {
    ...unsigned,
    available: false,
    unavailableVariantIds: [...unavailableVariantIds],
    packProblems: [...packProblems],
  };
}

/** The order fields an order change writes: quoted lines, add-ons, discounts, shipping, uses and prior orders. */
export function orderFieldsOf({ priced, buyerOrdersBefore }: EvaluatedCart): OrderFields {
  return {
    lines: priced.tokenLines.map(({ variantId, unitPrice, originalPrice, offerIds }) => ({
      variantId,
      quotedUnitPrice: unitPrice,
      originalPrice,
      offerIds,
    })),
    addons: [...priced.tokenAddons],
    quoteDiscounts: JSON.stringify(priced.tokenDiscounts),
    quotedShipping: priced.delivery.price,
    appliedOffers: [...priced.tokenUses],
    buyerOrdersBefore,
  };
}
