import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { dashboardOrderClientSchema, dashboardOrderLineSchema } from '../orders/duplicate-order';
import { MAX_QUOTE_LINES } from '../pricing/constants';
import type { PackedUnits } from '../pricing/pack-contents';

/** Where an order's shipping price came from: the engine's quote, or typed by an agent (D4303). */
export const SHIPPING_PRICE_SOURCES = ['quote', 'manual'] as const;
/** One of {@link SHIPPING_PRICE_SOURCES}. */
export type ShippingPriceSource = (typeof SHIPPING_PRICE_SOURCES)[number];

/** The header that carries the key making a dashboard create or duplicate safe to retry (D4300). */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
/** An idempotency key: a uuid the dashboard makes once per form open. */
export const idempotencyKeySchema = z.uuid();

/**
 * `POST /orders/:id/edit` and `/edit-preview` (D4301): the whole cart, the buyer and the total the agent saw. Business,
 * store, channel and any price are never accepted: the server re-prices (ADR 0004). A manual shipping price needs its
 * source named, so a typed price can never pass as a quote. Without `client` the order keeps its stored buyer,
 * delivery and note (an upsell Switch changes the cart only, D4304); without `lines` it keeps its cart lines.
 */
export const orderEditInputSchema = z
  .strictObject({
    lines: z.array(dashboardOrderLineSchema).min(1).max(MAX_QUOTE_LINES).optional(),
    removeAddonOfferIds: z.array(z.string()).max(MAX_QUOTE_LINES).optional(),
    client: dashboardOrderClientSchema.optional(),
    shippingPrice: moneySchema.optional(),
    shippingPriceSource: z.enum(SHIPPING_PRICE_SOURCES).optional(),
    expectedTotal: moneySchema,
  })
  .refine((body) => body.shippingPrice === undefined || body.shippingPriceSource === 'manual');

/** A parsed {@link orderEditInputSchema} body. */
export type OrderEditInput = z.output<typeof orderEditInputSchema>;

/** The money of an order, in whole DZD. */
export interface OrderTotals {
  goods: number;
  shipping: number;
  discounts: number;
  total: number;
}

/** One cart line of a preview. */
export interface OrderEditPreviewLine {
  variantId: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** What is in one pack; null for a product that is not a pack. */
  contents: PackedUnits[] | null;
}

/** What an edit would do, computed by the engine without writing (D4301). `before` and `drift` are null when the stored cart has no price today. */
export interface OrderEditPreview {
  before: OrderTotals | null;
  after: OrderTotals;
  delta: number;
  drift: number | null;
  lines: OrderEditPreviewLine[];
  /** i18n ids of what changed, never prose. */
  fields: string[];
}
