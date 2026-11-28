import type { OrderChannel } from '@cod/shared';

/*
 * What the intake asks the order writer to build (ADR 0004 "How the quote becomes Vendure totals"): every amount comes
 * from the verified quote token, whole DZD, never from the client.
 */

/** One order line at the unit price the token signed: a cart line `l[]` or an add-on `a[]`. */
export interface QuotedLine {
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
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

/** The order to build: the guest customer, the quoted lines, shipping and discounts, and the total `t` to check. */
export interface OrderBuildRequest {
  readonly customerId: string;
  readonly recipient: OrderRecipient;
  readonly lines: readonly QuotedLine[];
  readonly shipping: number;
  readonly discounts: readonly QuotedDiscount[];
  readonly total: number;
  readonly channel: OrderChannel;
}

/** The Vendure order once built and checked against `t`, in `ArrangingPayment`. */
export interface BuiltOrder {
  readonly orderId: string;
  readonly totalWithTax: number;
}
