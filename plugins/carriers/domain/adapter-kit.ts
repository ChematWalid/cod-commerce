const SECOND_MS = 1_000;

/** The most answers one process keeps for one carrier system, all accounts together. */
export const CACHE_MAX_ENTRIES = 2_000;
/** How long one request may wait for its turn, before the call is put off instead. */
export const PACE_MAX_WAIT_MS = 5 * SECOND_MS;
/** How long an account is left alone after a "too many requests" that names no usable delay. */
export const HOLD_DEFAULT_SECONDS = 30;
/** The longest delay believed: a carrier's longest limit is a day's. */
export const HOLD_MAX_SECONDS = 86_400;
/** How long the site of the labels may take: a call that reaches its own 30 s counts against the carrier's breaker. */
export const LABEL_SITE_WAIT_MS = 10 * SECOND_MS;

/** Answers and places an adapter could not use, by system, operation and problem. */
export const ADAPTER_PROBLEMS_METRIC = 'carrier_adapter_problems_total';
