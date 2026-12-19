import type { OrderChannel } from '@cod/shared';

/*
 * What the intake asks the order writer to build (ADR 0004 "How the quote becomes Vendure totals"): every amount comes
 * from the verified quote token, whole DZD, never from the client.
 */

/** Which add-on offer an add-on line `a[]` came from, and the cart variant it rides with (null: any order, D2506). */
export interface AddonIdentity {
  readonly offerId: string;
  readonly parentVariantId: string | null;
}

/**
 * One order line at the unit price the token signed: a cart line `l[]` (a gift line carries the offer that gifted it,
 * `g`, D2504), or an add-on `a[]` carrying its `addon`. Both marks keep the line apart in Vendure from a cart line of
 * the same variant and price.
 */
export interface QuotedLine {
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly giftOfferId?: string;
  readonly addon?: AddonIdentity;
}

/** One order discount `d[]` the token signed: which offer, how much, and the code that unlocked it if any. */
export interface QuotedDiscount {
  readonly offerId: string;
  readonly amount: number;
  readonly code?: string;
}

/** Who receives the parcel and where. The phone is E.164 (D3304); the address is the buyer's own words. */
export interface OrderRecipient {
  readonly name: string;
  readonly phoneE164: string;
  readonly provinceCode: string;
  readonly townOns: string;
  readonly address?: string;
}

/**
 * The order to build: the guest customer, the quoted lines, shipping and discounts, the total `t` to check, and the
 * buyer's note for the delivery when given (#352).
 */
export interface OrderBuildRequest {
  readonly customerId: string;
  readonly recipient: OrderRecipient;
  readonly note?: string;
  readonly lines: readonly QuotedLine[];
  readonly shipping: number;
  readonly discounts: readonly QuotedDiscount[];
  readonly total: number;
  readonly channel: OrderChannel;
}

/** A product id by the id of each variant the order holds. */
export type ProductIdsByVariant = Readonly<Record<string, string>>;

/**
 * The Vendure order once built and checked against `t`, in `ArrangingPayment`, with its variants' products and every
 * translated name of those products (the order's search text, D4205).
 */
export interface BuiltOrder {
  readonly orderId: string;
  readonly totalWithTax: number;
  readonly productIds: ProductIdsByVariant;
  readonly productNames: readonly string[];
}
