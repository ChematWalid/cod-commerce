import type { Quote } from '@cod/shared';
import type { StoreScope } from '../store-scope';

export const OFFER_CODE_RESULTS = ['applied', 'invalid', 'expired', 'exhausted', 'not_eligible'] as const;
export const OFFER_LIMITS = ['per_buyer', 'total'] as const;

export const PACK_LINE_OUTCOMES = [
  'ok',
  'choice_needed',
  'pack_changed',
  'not_available',
  'sold_out',
  'too_many_units',
  'too_many_products',
] as const;

export type PackLineOutcome = (typeof PACK_LINE_OUTCOMES)[number];

export interface PackLineAnswer {
  readonly variantId: string;
  readonly outcome: PackLineOutcome;
}

export type OfferCodeResult = (typeof OFFER_CODE_RESULTS)[number];
export type OfferLimit = (typeof OFFER_LIMITS)[number];

/** What the pricing of a quote reports (#552): never a code, a phone or an id. */
export interface PricingSignalsPort {
  /**
   * Starts the `pricing.quote` measure; call the result with the quote, or with nothing when pricing threw. `knowsBuyer`
   * says the quote reads a real buyer's history: without it a per-buyer refusal is not a limit hit. Never throws.
   */
  quoteStarted(knowsBuyer: boolean): (quote?: Quote) => void;

  packLinesPriced(scope: StoreScope, answers: readonly PackLineAnswer[]): void;
}
