import type { ExchangeAmounts, LineProblem } from '@cod/shared';
import { codeOf } from '../../model/api-error';
import type { OrderDetailDto } from '../../order-detail/dto';
import type { EditPreviewDto, ExchangeQuoteDto, QuoteDto } from '../dto';
import { type FormField, lineKeyOf } from './form';

/** Where the server's total for the form's current content stands. */
export type PricingStatus = 'idle' | 'pending' | 'error' | 'ready';

/** The money of the form as the server answered it, the same for a quote and an edit preview. */
export interface PricingView {
  readonly status: PricingStatus;
  readonly total: number | null;
  readonly shipping: number | null;
  readonly discounts: number | null;
  /** The change from the order's stored total; an edit only. */
  readonly delta: number | null;
  readonly unavailableVariantIds: readonly string[];
  /** False when the store's fees price nothing for the place. */
  readonly deliveryPriced: boolean;
  readonly lineTotals: ReadonlyMap<string, number>;
  /** The refusal's message id, when status is `error`. */
  readonly errorId: string | null;
  /** The server's credit, collect and owed; an exchange only. */
  readonly amounts?: ExchangeAmounts;
}

export const IDLE_PRICING: PricingView = {
  status: 'idle',
  total: null,
  shipping: null,
  discounts: null,
  delta: null,
  unavailableVariantIds: [],
  deliveryPriced: true,
  lineTotals: new Map(),
  errorId: null,
};

const unavailableIn = (problems: readonly LineProblem[]): readonly string[] =>
  problems.filter(({ reason }) => reason === 'not-available').map(({ variantId }) => variantId);

/** A quote of a create or duplicate cart. */
export const pricingOfQuote = (quote: QuoteDto): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: quote.total,
  shipping: quote.shipping,
  discounts: quote.discounts,
  unavailableVariantIds: unavailableIn(quote.lineProblems),
  deliveryPriced: quote.deliveryPriced,
});

/** A quote of an exchange: the new order's money and the exchange's own amounts. */
export const pricingOfExchangeQuote = (quote: ExchangeQuoteDto): PricingView => ({
  ...pricingOfQuote(quote),
  amounts: { credit: quote.credit, collect: quote.collect, owed: quote.owed },
});

/** An edit preview: the "after" money, the change from the stored total and the priced lines. */
export const pricingOfPreview = (preview: EditPreviewDto): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: preview.after.total,
  shipping: preview.after.shipping,
  discounts: preview.after.discounts,
  delta: preview.delta,
  lineTotals: new Map(preview.lines.map((line) => [lineKeyOf(line), line.lineTotal])),
});

/** An edit form that still equals its order: the order's own stored money, nothing for the server to price. */
export const pricingOfStored = (totals: OrderDetailDto['totals']): PricingView => ({
  ...IDLE_PRICING,
  status: 'ready',
  total: totals.total,
  shipping: totals.shipping,
  discounts: totals.discountTotal,
});

/** The variant ids a refusal names (an edit of a cart with a product the store cannot sell). */
export function unavailableIdsOf(error: unknown): readonly string[] {
  if (typeof error !== 'object' || error === null || !('extensions' in error)) return [];
  const { extensions } = error;
  if (typeof extensions !== 'object' || extensions === null || !('lineProblems' in extensions)) return [];
  const { lineProblems } = extensions;
  return Array.isArray(lineProblems) ? unavailableIn(lineProblems as readonly LineProblem[]) : [];
}

const DELIVERY_UNAVAILABLE_CODE = 'order-ops.delivery-unavailable';

/** A pricing that failed: the refusal's sentence, and what it says about the cart or the delivery. */
export const pricingOfError = (error: unknown, errorId: string): PricingView => ({
  ...IDLE_PRICING,
  status: 'error',
  unavailableVariantIds: unavailableIdsOf(error),
  deliveryPriced: codeOf(error) !== DELIVERY_UNAVAILABLE_CODE,
  errorId,
});

interface BlockInput {
  readonly hasStore: boolean;
  readonly errors: ReadonlySet<FormField>;
  readonly pricing: PricingView;
  /** The agent saw nothing wrong to fix: an edit with no change has nothing to save. */
  readonly changed: boolean;
}

/**
 * Why the submit button is disabled, as a catalogue id, or null when it is not. The order is the order an agent
 * fixes things in: what they must add, what they must fill in, then what the server says about the cart.
 */
export function submitBlockOf({ hasStore, errors, pricing, changed }: BlockInput): string | null {
  if (!hasStore) return 'order-ops.form-block-store';
  if (errors.has('lines')) return 'order-ops.form-block-lines';
  if (errors.size > 0) return 'order-ops.form-block-fields';
  if (!changed) return 'order-ops.form-block-unchanged';
  if (pricing.status === 'idle' || pricing.status === 'pending') return 'order-ops.form-block-pricing';
  if (pricing.unavailableVariantIds.length > 0) return 'order-ops.form-block-unavailable';
  if (!pricing.deliveryPriced) return 'order-ops.form-block-delivery';
  return pricing.status === 'error' ? 'order-ops.form-block-quote-error' : null;
}

interface StateInput {
  readonly enabled: boolean;
  /** The debounced input is the form's current input. */
  readonly caughtUp: boolean;
  readonly fetching: boolean;
  readonly failed: boolean;
  readonly error: unknown;
  readonly errorId: string;
  readonly answer: PricingView | null;
}

const PENDING_PRICING: PricingView = { ...IDLE_PRICING, status: 'pending' };

/** The view of the server's answer to the form's current content: idle, still asking, refused, or ready. */
export function pricingViewOf(input: StateInput): PricingView {
  if (!input.enabled) return IDLE_PRICING;
  if (!input.caughtUp || input.fetching) return PENDING_PRICING;
  if (input.failed) return pricingOfError(input.error, input.errorId);
  return input.answer ?? PENDING_PRICING;
}

/** Until the live quote answers, the prefill's own flags mark the lines the store cannot sell today. */
export const withPrefillFlags = (pricing: PricingView, lineProblems: readonly LineProblem[]): PricingView =>
  pricing.status === 'ready' ? pricing : { ...pricing, unavailableVariantIds: unavailableIn(lineProblems) };
