/** The most answers one process keeps for one carrier system, all accounts together. */
export const CACHE_MAX_ENTRIES = 2_000;
/** How long one request may wait for its turn, before the call is put off instead. */
export const PACE_MAX_WAIT_MS = 5_000;
/** How long an account is left alone after a "too many requests" that names no usable delay. */
export const HOLD_DEFAULT_SECONDS = 30;
/** The longest delay believed: a carrier's longest limit is a day's. */
export const HOLD_MAX_SECONDS = 86_400;
/** How long the site of the labels may take: a call that reaches its own 30 s counts against the carrier's breaker. */
export const LABEL_SITE_WAIT_MS = 10_000;
/** How long the reads before a create may take: past it nothing was sent, while a call that reaches its 30 s may have. */
export const LOOKUP_MAX_WAIT_MS = 20_000;

/** Answers and places an adapter could not use, by system, operation and problem. */
export const ADAPTER_PROBLEMS_METRIC = 'carrier_adapter_problems_total';
