import type { StorefrontClientEvent } from '@cod/shared';

export const CART_QUOTE_OUTCOMES = ['quoted', 'unavailable', 'refused', 'error'] as const;

export type CartQuoteOutcome = (typeof CART_QUOTE_OUTCOMES)[number];

/** What the storefront api counts (#554, #552). */
export interface StorefrontSignalsPort {
  clientIssue(event: StorefrontClientEvent): void;
  cdnPurge(result: 'ok' | 'failed'): void;
  cartQuote(outcome: CartQuoteOutcome): void;
}
