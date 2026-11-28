/** The P3 statuses a `cod_order` row can hold: the Vendure states the minimal order process reaches (D3406). */
export const COD_ORDER_STATUSES = ['Pending', 'Confirmed', 'Scheduled', 'Cancelled', 'Returned'] as const;

/** The status of an order that never counts toward a buyer's history or per-buyer offer usage (D3416). */
export const CANCELLED_COD_ORDER_STATUS = 'Cancelled' satisfies (typeof COD_ORDER_STATUSES)[number];

/** Days an `intake_hold` row is kept for the spam review before it expires (D3411). */
export const INTAKE_HOLD_RETENTION_DAYS = 30;

/*
 * Protocol identifiers of the ADR 0004/0009 order mechanics (D3406, D3407): the codes Vendure stores on each channel's
 * shipping method, payment method and promotion, and the codes of the configurable operations behind them.
 */

/** The code of each store channel's "COD delivery" shipping method. */
export const COD_SHIPPING_METHOD_CODE = 'cod-delivery';
/** The code of each store channel's cash-on-delivery payment method. */
export const COD_PAYMENT_METHOD_CODE = 'cod';
/** The payment handler that authorizes a COD payment: the money is collected at the door. */
export const COD_PAYMENT_HANDLER_CODE = 'cod';
/** The eligibility checker that admits the COD payment only on an intake transaction (ADR 0009 §12). */
export const COD_PAYMENT_ELIGIBILITY_CODE = 'cod-intake-only';
/** The shipping calculator that charges the quote's shipping `sh`. */
export const QUOTE_SHIPPING_CALCULATOR_CODE = 'quote-shipping';
/** The promotion condition that holds when an order carries quote discounts. */
export const QUOTE_DISCOUNTS_CONDITION_CODE = 'has-quote-discounts';
/** The promotion action that applies the quote's order discounts `d[]`. */
export const QUOTE_DISCOUNTS_ACTION_CODE = 'quote-discounts';

/** The country of every COD shipping address: the platform delivers in Algeria only. */
export const ORDER_COUNTRY_CODE = 'DZ';

/** Hex characters of the phone hash in a guest customer's email (D3408). */
export const GUEST_EMAIL_HASH_LENGTH = 16;
/** The reserved domain of guest customer emails: `.invalid` never resolves, so no mail can leave (D3408). */
export const GUEST_EMAIL_DOMAIN = 'buyers.invalid';

/** Stores one converge page reads (D3407): the most tenancy's store directory answers, as in delivery pricing. */
export const CONVERGE_PAGE_SIZE = 500;

/** Machine-readable codes of the order mechanics' internal errors; none reaches a buyer as such. */
export const ORDER_INTAKE_ERROR_CODES = {
  ORDER_BUILD_REFUSED: 'order-intake.order-build-refused',
  ORDER_TOTAL_MISMATCH: 'order-intake.order-total-mismatch',
  QUOTE_DISCOUNTS_INVALID: 'order-intake.quote-discounts-invalid',
  CHANNEL_CONVERGE_FAILED: 'order-intake.channel-converge-failed',
} as const;
