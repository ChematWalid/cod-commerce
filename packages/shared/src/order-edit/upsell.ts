import { z } from 'zod';
import { dashboardOrderLineSchema } from '../orders/duplicate-order';
import { MAX_QUOTE_LINES } from '../pricing/constants';

/** The kinds of an upsell option: the current cart, a bigger quantity tier, or the quantity that frees delivery. */
export const OFFER_OPTION_KINDS = ['now', 'tier', 'free_delivery'] as const;
/** One of {@link OFFER_OPTION_KINDS}. */
export type OfferOptionKind = (typeof OFFER_OPTION_KINDS)[number];

/** Most candidates one request prices (D4304). */
export const OFFER_OPTIONS_MAX = 6;

/** Why an order gets no upsell panel: several products, a gift or an add-on, or an order past editing. */
export const UPSELL_UNAVAILABLE_REASONS = ['multi-line', 'not-editable'] as const;
/** One of {@link UPSELL_UNAVAILABLE_REASONS}. */
export type UpsellUnavailableReason = (typeof UPSELL_UNAVAILABLE_REASONS)[number];

/** One priced upsell row; `delta` is `total` minus the order's stored total. */
export interface OfferOption {
  kind: OfferOptionKind;
  quantity: number;
  total: number;
  delta: number;
  closest: boolean;
  freeDelivery: boolean;
}

/** `GET /orders/:id/offer-options`: the current cart and the options above it (D4304). */
export interface OfferOptions {
  now: OfferOption;
  options: OfferOption[];
  unavailable?: UpsellUnavailableReason;
}

/**
 * `POST /orders/:id/reprice-preview`: any cart for the order, priced as an edit preview with the order's own buyer
 * and delivery. Never a price, business, store or channel (ADR 0004).
 */
export const repricePreviewInputSchema = z.strictObject({
  cart: z.strictObject({
    lines: z.array(dashboardOrderLineSchema).min(1).max(MAX_QUOTE_LINES),
    removeAddonOfferIds: z.array(z.string()).max(MAX_QUOTE_LINES).optional(),
  }),
});

/** A parsed {@link repricePreviewInputSchema} body. */
export type RepricePreviewInput = z.output<typeof repricePreviewInputSchema>;
