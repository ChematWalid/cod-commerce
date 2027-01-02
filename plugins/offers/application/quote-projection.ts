import type { LineProblem, Quote } from '@cod/shared';
import type { PricedQuote } from '../domain/engine/priced-quote';
import type { PacksByVariant } from '../domain/ports/pack-options.port';
import type { OrderFields } from './order-change';

/** The engine's pricing of a cart and what the store refused of its lines. */
export interface EvaluatedCart {
  readonly priced: PricedQuote;
  readonly refusedLines: readonly LineProblem[];
  readonly packs: PacksByVariant;
  /** The buyer's orders before the cart's order, as priced; null without a buyer. */
  readonly buyerOrdersBefore: number | null;
  readonly isDeliveryFeeUnknown: boolean;
}

export const deliveryOf = ({ priced: { delivery }, isDeliveryFeeUnknown }: EvaluatedCart) => ({
  isPriced: delivery.resolved,
  isFeeUnknown: isDeliveryFeeUnknown,
  isWaived: delivery.waived,
});

export const hasPriceToday = ({ priced, refusedLines }: EvaluatedCart): boolean =>
  refusedLines.length === 0 && priced.rejectedAddons.every(({ reason }) => reason !== 'unavailable');

/** The quote without the engine's token parts (`tokenLines`, `tokenDiscounts`, `tokenUses`, `phoneUsed`). */
export function publicQuoteOf(priced: PricedQuote): Omit<Quote, 'quoteToken' | 'expiresAt'> {
  const { currency, lines, discounts, subtotal, discountTotal, delivery, total, savings, nudge } = priced;
  const { applied, skipped, rejectedCodes, rejectedAddons, suggestions, available } = priced;
  const { orderPricingMode, lineProblems } = priced;
  return {
    ...{ currency, lines, discounts, subtotal, discountTotal, delivery, total, savings, nudge },
    ...{ applied, skipped, rejectedCodes, rejectedAddons, suggestions, available, orderPricingMode },
    lineProblems,
  };
}

/** The quote without a token; `available: false` when a line has a problem. */
export function unsignedQuoteOf(priced: PricedQuote, lineProblems: readonly LineProblem[]): Quote {
  const unsigned = { ...publicQuoteOf(priced), quoteToken: null, expiresAt: null };
  if (lineProblems.length === 0) return unsigned;
  return { ...unsigned, available: false, lineProblems: [...lineProblems] };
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

/** The engine's pricing of a cart and the quote the buyer gets. */
export interface PricedCart {
  readonly priced: PricedQuote;
  readonly quote: Quote;
}

export const quoteOfChange = ({ priced, refusedLines }: EvaluatedCart): Quote => unsignedQuoteOf(priced, refusedLines);
