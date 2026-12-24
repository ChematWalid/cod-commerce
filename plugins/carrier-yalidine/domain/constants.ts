const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** How long the carrier's own lists of wilayas, communes and centres are kept. */
export const REFERENCE_TTL_MS = 6 * HOUR_MS;
/** How long a fee table is kept: long enough for the runs of one price sync to add up. */
export const FEES_TTL_MS = HOUR_MS;
/** The most answers one process keeps, all accounts together. */
export const CACHE_MAX_ENTRIES = 2_000;
/** The longest page the carrier's lists give. */
export const LIST_PAGE_SIZE = 1_000;

/** How long one request may wait for its turn, before the call is put off instead. */
export const PACE_MAX_WAIT_MS = 5 * SECOND_MS;
/** How long an account is left alone after a "too many requests" that names no usable delay. */
export const HOLD_DEFAULT_SECONDS = 30;
/** The longest delay believed: the carrier's longest limit is a day's. */
export const HOLD_MAX_SECONDS = 86_400;
/** How long the site of the labels may take: a call that reaches its own 30 s counts against the carrier's breaker. */
export const LABEL_SITE_WAIT_MS = 10 * SECOND_MS;
/** How long one run of a price sync goes on asking; a carrier call is cut off at 30 s. */
export const PRICE_RUN_MS = 15 * SECOND_MS;
/** When a price sync that ran out of time goes on. */
export const PRICE_RETRY_SECONDS = 60;

/** Nobody says how late a create may still land, so an unanswered one is waited out for longer than usual (D5403). */
export const LATE_CREATE_SECONDS = 900;

/** Why we or the carrier refused a parcel: fixed codes, since the carrier's own words may quote the buyer. */
export const REJECTION_DETAILS = {
  refused: 'carrier-refused',
  cancelled: 'parcel-cancelled',
  notOpen: 'carrier-not-open',
  overMaximum: 'amount-over-maximum',
  departureUnknown: 'departure-wilaya-unknown',
  placesUnreadable: 'places-unreadable',
} as const;

/** The platform meter every plugin's signals go to (ADR 0015). */
export const METER_NAME = 'cod-platform';
/** Answers and places we could not use, by system, operation and problem. */
export const PROBLEMS_METRIC = 'carrier_adapter_problems_total';
