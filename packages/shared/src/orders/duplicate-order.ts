import { z } from 'zod';
import { orderClientSchema } from '../intake/order-draft';
import { MAX_LINE_QUANTITY, MAX_QUOTE_LINES } from '../pricing/constants';
import { pricingIdSchema } from '../pricing/core-id';
import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS, packContentsSchema } from '../pricing/pack-contents';

/** How an order is delivered: to the door, or to the carrier's stop desk. */
export const ORDER_DELIVERY_TYPES = ['home', 'stopdesk'] as const;

const client = orderClientSchema.shape;

/**
 * The buyer of an order a merchant places (D4110), with the storefront form's text rules. `wilayaCode` and
 * `communeOns` read as the draft's `provinceCode` and `townOns`; an absent address or note is null or missing.
 */
export const dashboardOrderClientSchema = z.strictObject({
  name: client.name,
  phone: client.phone,
  wilayaCode: client.provinceCode,
  communeOns: client.townOns,
  address: client.address.unwrap().nullish(),
  deliveryType: z.enum(ORDER_DELIVERY_TYPES),
  note: client.note.unwrap().nullish(),
});

/**
 * One line of a merchant's order: a variant and a quantity. `productId` is accepted so a prefill can be sent back as it
 * came, and ignored: the variant names the product. Any price field is refused: the server prices (ADR 0004).
 */
export const dashboardOrderLineSchema = z.strictObject({
  variantId: pricingIdSchema,
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  productId: z.string().nullish(),
  contents: packContentsSchema.nullish(),
});

/** `POST /orders/:id/duplicate`: the buyer and the lines; the order is placed at today's calculated total (D4110). */
export const duplicateOrderRequestSchema = z.strictObject({
  orderClient: dashboardOrderClientSchema,
  orderItems: z.array(dashboardOrderLineSchema).min(1).max(MAX_QUOTE_LINES),
});

/** A parsed {@link dashboardOrderClientSchema} buyer: the phone in E.164. */
export type DashboardOrderClient = z.output<typeof dashboardOrderClientSchema>;
/** A parsed {@link duplicateOrderRequestSchema} body. */
export type DuplicateOrderRequest = z.output<typeof duplicateOrderRequestSchema>;

/**
 * What placing a merchant's order can be refused with, by order-ops' own codes (`ORDER_OPS_ERROR_CODES`): an exchange is
 * placed the same way, so the returns routes answer them too.
 */
export const ORDER_PLACEMENT_CODES = {
  INVALID_INPUT: 'order-ops.invalid-input',
  OUT_OF_STOCK: 'order-ops.order-out-of-stock',
  PACK_REFUSED: 'order-ops.pack-refused',
  TOO_MANY_UNITS: 'order-ops.too-many-units',
  TOO_MANY_PRODUCTS: 'order-ops.too-many-products',
  DELIVERY_UNAVAILABLE: 'order-ops.delivery-unavailable',
  ORDER_CHANGED: 'order-ops.order-changed',
  STORE_UNAVAILABLE: 'order-ops.store-unavailable',
  TOTAL_CHANGED: 'order-ops.order-total-changed',
  KEY_REQUIRED: 'order-ops.idempotency-key-required',
  KEY_REUSED: 'order-ops.idempotency-key-reused',
  CLAIM_UNFINISHED: 'order-ops.idempotency-claim-unfinished',
} as const;

const LIMIT_OF_CODE: ReadonlyMap<string, number> = new Map([
  [ORDER_PLACEMENT_CODES.TOO_MANY_UNITS, MAX_ORDER_UNITS],
  [ORDER_PLACEMENT_CODES.TOO_MANY_PRODUCTS, MAX_ORDER_PACKED_PRODUCTS],
]);

/** The number the message of a refusal by size names, or undefined for any other code. */
export const orderSizeLimitOf = (code: string): number | undefined => LIMIT_OF_CODE.get(code);
