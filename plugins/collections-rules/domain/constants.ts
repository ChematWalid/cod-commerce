/** Every member of an automatic collection sits at this position; the list orders them newest product first (D2318). */
export const AUTOMATIC_MEMBER_POSITION = 0;

/** The position of the first product of a manual collection; the next ones follow at +1 (D2318). */
export const FIRST_MANUAL_POSITION = 0;

/** The smallest core id (product, collection) Vendure issues: its int ids start at 1, so 0 names nothing. */
export const MIN_CORE_ID = 1;

/** Products read per keyset page when a rule is matched over a whole store: the facts reader's batch (D2308, D2312). */
export const STORE_WALK_PAGE_SIZE = 100;

/** The retry delay a rate-limited refusal names when the limiter gave none: the soonest a caller may come back. */
export const MIN_RETRY_AFTER_SECONDS = 1;
/** Businesses read per page by the reconcile sweeps (D2336): tenancy's directory answers at most 500 at once. */
export const RECONCILE_BUSINESS_PAGE_SIZE = 500;

/** The platform meter and the collections signals on it (issue 551). */
export const PLATFORM_METER_NAME = 'cod-platform';
export const MEMBERSHIP_EVENTS_METRIC = 'collections_membership_events_total';
export const RECOMPUTE_METRIC = 'collections_recompute_total';
export const RECOMPUTE_DURATION_METRIC = 'collections_recompute_duration_seconds';
export const VERSION_CHECKS_METRIC = 'collections_version_checks_total';
export const RECOMPUTE_DURATION_BUCKETS_SECONDS = [0.1, 0.5, 1, 5, 15, 60, 300] as const;
