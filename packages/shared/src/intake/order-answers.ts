import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { publicQuoteSchema } from '../storefront/checkout';

/*
 * What `POST /store/orders` answers (D3402). A held intake answers with the same 201 shape as an accepted one, with
 * `track: null` (D3411), so the buyer sees the normal thank-you page. The `null` does reveal the hold to a caller that
 * inspects the body; D3411 accepts that risk until P4.S5.
 */

const moneySchema = z.number().int().min(0).max(MONEY_MAX_DZD);

/** A discount applied to the order: which offer, how much, and the code that unlocked it if any. */
const orderDiscountSchema = z.object({ offerId: z.string().min(1), amount: moneySchema, code: z.string().optional() });

/** The buyer block as stored: the phone already in E.164. */
const acceptedClientSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  provinceCode: z.string().min(1),
  townOns: z.string().min(1),
  address: z.string().optional(),
  note: z.string().optional(),
});

/** One ordered line at the price the order was placed at; names and images stay with the catalog (D3428). */
const acceptedItemSchema = z.object({
  variantId: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: moneySchema,
  totalPrice: moneySchema,
});

/**
 * `201` of `POST /store/orders`: the pending order and what the buyer pays. `id` is opaque; `track` is the order
 * number (`#00000001`) or `null` while the intake is held. Unknown keys (the retired `mock`) are stripped.
 */
export const publicOrderAcceptedSchema = z.object({
  id: z.string().min(1),
  status: z.literal('pending'),
  total: moneySchema,
  shippingPrice: moneySchema,
  subtotal: moneySchema,
  discountTotal: moneySchema,
  discounts: z.array(orderDiscountSchema),
  orderClient: acceptedClientSchema,
  orderItems: z.array(acceptedItemSchema),
  track: z.string().min(1).nullable(),
});

/** An accepted (or held) order. */
export type PublicOrderAccepted = z.output<typeof publicOrderAcceptedSchema>;

/** `202` of `POST /store/orders`: the database was down and the verified submit was spooled for replay (D3424). */
export const publicOrderSpooledSchema = z.object({ status: z.literal('received') });

/** A spooled submit. */
export type PublicOrderSpooled = z.output<typeof publicOrderSpooledSchema>;

/** Error code of a draft whose token no longer matches its cart or prices. */
export const QUOTE_MISMATCH_CODE = 'QUOTE_MISMATCH';

/** `409` of `POST /store/orders`: the token went stale; `quote` is a fresh public quote of the same cart (D3315). */
export const orderQuoteMismatchSchema = z.object({
  code: z.literal(QUOTE_MISMATCH_CODE),
  quote: publicQuoteSchema,
});

/** A quote mismatch answer. */
export type OrderQuoteMismatch = z.output<typeof orderQuoteMismatchSchema>;

/** Error code of a token already spent on another order or hold (ADR 0004 "Replay", D3409). */
export const QUOTE_USED_CODE = 'QUOTE_USED';

/** `409` of `POST /store/orders` for a reused token outside the replay window. */
export const orderQuoteUsedSchema = z.object({ code: z.literal(QUOTE_USED_CODE) });

/** A quote-used answer. */
export type OrderQuoteUsed = z.output<typeof orderQuoteUsedSchema>;
