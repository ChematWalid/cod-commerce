import { z } from 'zod';
import type { QuotePriceSource } from '../delivery/constants';
import { WILAYA_CODES } from '../wilayas/wilayas';

/** A query flag as REST sends it (`true`/`false` text) or GraphQL does (a boolean). */
const flagSchema = z.union([z.boolean(), z.enum(['true', 'false']).transform((text) => text === 'true')]);

/**
 * `GET /orders/:id/shipping-quote` (P4.S3 Task 6): where the order would go. The items are the order's own and an offer's
 * free delivery is never the caller's to set (D3301).
 */
export const orderShippingQuoteQuerySchema = z.strictObject({
  provinceCode: z.enum(WILAYA_CODES),
  townOns: z.coerce.number().int().positive().optional(),
  stopdesk: flagSchema,
});

/** A parsed {@link orderShippingQuoteQuerySchema}. */
export type OrderShippingQuoteQuery = z.output<typeof orderShippingQuoteQuerySchema>;

/** The delivery price of an order to a place, whole DZD; `resolved` false when the store does not deliver there. */
export interface OrderShippingQuote {
  price: number;
  source: QuotePriceSource | null;
  resolved: boolean;
}

/** `GET /orders/stopdesk-options`: the wilaya whose stop-desk communes the active store offers. */
export const stopdeskOptionsQuerySchema = z.strictObject({ provinceCode: z.enum(WILAYA_CODES) });
