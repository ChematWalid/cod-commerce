import {
  ACCOUNT_CAPACITY,
  CATALOG_BULK_EDIT_ACTOR_CAPACITY,
  CATALOG_BULK_EDIT_BUSINESS_CAPACITY,
  CATALOG_EXPORT_BUSINESS_CAPACITY,
  CATALOG_IMPORT_ACTOR_CAPACITY,
  CATALOG_IMPORT_BUSINESS_CAPACITY,
  CATALOG_MEDIA_ACTOR_CAPACITY,
  CATALOG_MEDIA_BUSINESS_CAPACITY,
  CATALOG_PACK_PREVIEW_ACTOR_CAPACITY,
  CATALOG_SCRAPE_ACTOR_CAPACITY,
  CATALOG_SCRAPE_BUSINESS_CAPACITY,
  COLLECTIONS_PREVIEW_ACTOR_CAPACITY,
  FINANCE_COLLECTION_ACTOR_CAPACITY,
  FINANCE_PREVIEW_ACTOR_CAPACITY,
  FINANCE_PRODUCT_SEARCH_ACTOR_CAPACITY,
  FINANCE_PROFIT_ACTOR_CAPACITY,
  COLLECTIONS_RULE_OPTIONS_ACTOR_CAPACITY,
  CUSTOMERS_BLOCK_IP_CAPACITY,
  CUSTOMERS_EXPORT_IP_CAPACITY,
  DAY_WINDOW_SECONDS,
  INVENTORY_EXPORT_IP_CAPACITY,
  INVENTORY_IMPORT_IP_CAPACITY,
  HOUR_WINDOW_SECONDS,
  IP_CAPACITY,
  ORDER_EXPORT_BUSINESS_CAPACITY,
  PARCEL_LABELS_BUSINESS_CAPACITY,
  MINUTE_WINDOW_SECONDS,
  ORDER_REPRICE_IP_CAPACITY,
  OTP_DAILY_CAPACITY,
  PROVINCES_IP_CAPACITY,
  REGISTER_IP_CAPACITY,
  RESET_PAIR_CAPACITY,
  SPAM_BACKTEST_IP_CAPACITY,
  STOREFRONT_ABANDONED_IP_CAPACITY,
  STOREFRONT_ABANDONED_PLATFORM_CAPACITY,
  STOREFRONT_ABANDONED_STORE_ALL_CAPACITY,
  STOREFRONT_ABANDONED_STORE_CAPACITY,
  STOREFRONT_QUOTE_IP_CAPACITY,
  STOREFRONT_QUOTE_STORE_CAPACITY,
  STOREFRONT_INTAKE_DEVICE_CAPACITY,
  STOREFRONT_INTAKE_IP_CAPACITY,
  STOREFRONT_INTAKE_STORE_CAPACITY,
  STOREFRONT_READ_IP_CAPACITY,
  STOREFRONT_BEACON_DEVICE_CAPACITY,
  STOREFRONT_CLIENT_EVENT_IP_CAPACITY,
  STOREFRONT_CLIENT_EVENT_SIGNER_CAPACITY,
  STOREFRONT_CLIENT_EVENT_WINDOW_SECONDS,
  STOREFRONT_TRACK_DEVICE_CAPACITY,
  STOREFRONT_VISITOR_IP_CAPACITY,
  STOREFRONT_VISITOR_PLATFORM_CAPACITY,
  STOREFRONT_VISITOR_SIGNER_CAPACITY,
  STOREFRONT_VISITOR_STORE_ALL_CAPACITY,
  STOREFRONT_RENDER_CAPACITY,
  TEAM_ACTOR_MAIL_CAPACITY,
  TEAM_INVITE_BUSINESS_CAPACITY,
  WEBHOOK_SUBSCRIPTION_IP_CAPACITY,
} from './constants';

/** What a policy does while Valkey is unreachable (D31). */
export type OutageMode = 'in-process' | 'open';

/**
 * A token bucket: it holds `capacity` tokens and refills one `capacity`th of that every
 * `windowSeconds / capacity`, so an idle key is full again after one window.
 */
export interface RateLimitPolicy {
  readonly capacity: number;
  readonly windowSeconds: number;
  /** `in-process`: the same policy runs in this process's memory. `open`: every request is allowed. */
  readonly outage: OutageMode;
}

const perMinute = (capacity: number, outage: OutageMode): RateLimitPolicy => ({
  capacity,
  windowSeconds: MINUTE_WINDOW_SECONDS,
  outage,
});

/** An hourly budget that keeps limiting from memory during an outage. */
const perHour = (capacity: number): RateLimitPolicy => ({
  capacity,
  windowSeconds: HOUR_WINDOW_SECONDS,
  outage: 'in-process',
});

/** Invitation mail keeps limiting from memory during an outage: each request sends an email (D205). */
const mailPerHour = perHour;

/**
 * Every policy (D29). Credential and token guessing policies keep limiting from memory during an outage,
 * because stock sessions stay up without Valkey and would otherwise be unthrottled; the rest fail open.
 */
export const RATE_LIMIT_POLICIES = {
  'login-pair': perMinute(ACCOUNT_CAPACITY, 'in-process'),
  'login-account': perMinute(ACCOUNT_CAPACITY, 'in-process'),
  'login-ip': perMinute(IP_CAPACITY, 'in-process'),
  'reset-pair': perMinute(RESET_PAIR_CAPACITY, 'in-process'),
  'reset-account': perMinute(ACCOUNT_CAPACITY, 'in-process'),
  'reset-ip': perMinute(IP_CAPACITY, 'in-process'),
  'token-redeem-ip': perMinute(IP_CAPACITY, 'in-process'),
  'otp-account': perMinute(ACCOUNT_CAPACITY, 'in-process'),
  'otp-ip': perMinute(IP_CAPACITY, 'in-process'),
  'otp-account-daily': { capacity: OTP_DAILY_CAPACITY, windowSeconds: DAY_WINDOW_SECONDS, outage: 'in-process' },
  'current-password-account': perMinute(ACCOUNT_CAPACITY, 'in-process'),
  'current-password-ip': perMinute(IP_CAPACITY, 'in-process'),
  'register-ip': { capacity: REGISTER_IP_CAPACITY, windowSeconds: HOUR_WINDOW_SECONDS, outage: 'open' },
  'subdomain-ip': perMinute(IP_CAPACITY, 'open'),
  // Public wilaya and commune reference data (D3117): nothing to guess, so it fails open.
  'provinces-ip': perMinute(PROVINCES_IP_CAPACITY, 'open'),
  // The webhook gateway's `GET` (D5413): it tells a known account key from a wrong one, so it keeps limiting.
  'webhook-subscription-ip': perMinute(WEBHOOK_SUBSCRIPTION_IP_CAPACITY, 'in-process'),
  // Team invitations (D205): the public accept and preview routes by address, the mail they send by business and actor.
  'invitation-accept-ip': perMinute(IP_CAPACITY, 'in-process'),
  'team-invite-business': mailPerHour(TEAM_INVITE_BUSINESS_CAPACITY),
  'team-invite-actor': mailPerHour(TEAM_ACTOR_MAIL_CAPACITY),
  'team-resend-actor': mailPerHour(TEAM_ACTOR_MAIL_CAPACITY),
  // Catalog media uploads (D2138): each one writes a file to the shared bucket, so they keep limiting from memory too.
  'catalog-media-business': perHour(CATALOG_MEDIA_BUSINESS_CAPACITY),
  'catalog-media-actor': perHour(CATALOG_MEDIA_ACTOR_CAPACITY),
  // Collection rule previews and builder options (D2338): each reads the whole store, so they keep limiting too.
  'collections-preview-actor': perMinute(COLLECTIONS_PREVIEW_ACTOR_CAPACITY, 'in-process'),
  'collections-rule-options-actor': perMinute(COLLECTIONS_RULE_OPTIONS_ACTOR_CAPACITY, 'in-process'),
  'finance-preview-actor': perMinute(FINANCE_PREVIEW_ACTOR_CAPACITY, 'in-process'),
  'finance-collection-actor': perMinute(FINANCE_COLLECTION_ACTOR_CAPACITY, 'in-process'),
  'finance-product-search-actor': perMinute(FINANCE_PRODUCT_SEARCH_ACTOR_CAPACITY, 'in-process'),
  'finance-profit-actor': perMinute(FINANCE_PROFIT_ACTOR_CAPACITY, 'in-process'),
  // Spam rule backtests by client address (D4614): each reads up to 500 orders, so they keep limiting from memory too.
  'spam-backtest-ip': perMinute(SPAM_BACKTEST_IP_CAPACITY, 'in-process'),
  // Order upsell options, re-price and edit previews and the create quote by client address (D4304): each runs the
  // pricing engine uncached, so they keep limiting from memory too.
  'order-reprice-ip': perMinute(ORDER_REPRICE_IP_CAPACITY, 'in-process'),
  // Customers exports and blocks by client address (D4721): an export builds a file of up to 10,000 rows in memory, a
  // block cancels orders one by one, so they keep limiting from memory too.
  'customers-export-ip': perMinute(CUSTOMERS_EXPORT_IP_CAPACITY, 'in-process'),
  'customers-block-ip': perMinute(CUSTOMERS_BLOCK_IP_CAPACITY, 'in-process'),
  'inventory-export-ip': perMinute(INVENTORY_EXPORT_IP_CAPACITY, 'in-process'),
  'inventory-import-ip': perMinute(INVENTORY_IMPORT_IP_CAPACITY, 'in-process'),
  // Catalog import, export, link import, bulk edit and pack preview (D2217): bucket, CPU and worker work, so they keep
  // limiting from memory too. Actor buckets are spent before business ones.
  'catalog-import-actor': perHour(CATALOG_IMPORT_ACTOR_CAPACITY),
  'catalog-import-business': perHour(CATALOG_IMPORT_BUSINESS_CAPACITY),
  'catalog-export-business': perHour(CATALOG_EXPORT_BUSINESS_CAPACITY),
  'catalog-scrape-actor': perHour(CATALOG_SCRAPE_ACTOR_CAPACITY),
  'catalog-scrape-business': perHour(CATALOG_SCRAPE_BUSINESS_CAPACITY),
  'catalog-bulk-edit-actor': perHour(CATALOG_BULK_EDIT_ACTOR_CAPACITY),
  'catalog-bulk-edit-business': perHour(CATALOG_BULK_EDIT_BUSINESS_CAPACITY),
  'catalog-pack-preview-actor': perHour(CATALOG_PACK_PREVIEW_ACTOR_CAPACITY),
  // Order exports (D4209): each counts the filter, then writes a file or queues a job on the shared worker and bucket,
  // so they keep limiting from memory too.
  'order-export-business': perHour(ORDER_EXPORT_BUSINESS_CAPACITY),
  // Parcel label PDFs (D5217): each is a job on the shared worker and a file in the bucket.
  'parcel-labels-business': perHour(PARCEL_LABELS_BUSINESS_CAPACITY),
  // Signed storefront renders that name no buyer, keyed by signing key (D3213); reads only, so they fail open.
  'storefront-render': perMinute(STOREFRONT_RENDER_CAPACITY, 'open'),
  // Public storefront catalog reads by buyer address (D3213); reads only, so they fail open.
  'storefront-read': perMinute(STOREFRONT_READ_IP_CAPACITY, 'open'),
  // Storefront shipping and cart quotes by buyer address, or by store when the signature names no buyer (D3302). Each
  // one reads the DB uncached, so they keep limiting from memory during an outage.
  'storefront-quote': perMinute(STOREFRONT_QUOTE_IP_CAPACITY, 'in-process'),
  'storefront-quote-store': perMinute(STOREFRONT_QUOTE_STORE_CAPACITY, 'in-process'),
  // Order submits by (store, device), (store, buyer address) and store (D3410). The order intake consumes them and
  // holds an over-limit submit instead of refusing it; they fail open, so a Valkey outage never holds an order.
  'storefront-intake-device': perMinute(STOREFRONT_INTAKE_DEVICE_CAPACITY, 'open'),
  'storefront-intake-ip': perMinute(STOREFRONT_INTAKE_IP_CAPACITY, 'open'),
  'storefront-intake-store': perMinute(STOREFRONT_INTAKE_STORE_CAPACITY, 'open'),
  // Abandoned-checkout sends by buyer address, or by signer and store when the signature names no buyer (D3422). A
  // capture is best effort, so they fail open: a Valkey outage never drops one.
  'storefront-abandoned': perMinute(STOREFRONT_ABANDONED_IP_CAPACITY, 'open'),
  'storefront-abandoned-store': perMinute(STOREFRONT_ABANDONED_STORE_CAPACITY, 'open'),
  // Every abandoned-checkout send of a store, whatever its address (D3471). It keeps limiting from memory during an
  // outage: each send writes a row kept 90 days, so the cap must hold while the per-address buckets fail open.
  'storefront-abandoned-store-all': perMinute(STOREFRONT_ABANDONED_STORE_ALL_CAPACITY, 'in-process'),
  // Every abandoned-checkout send of every store (#355), keyed by one platform key: the per-store caps multiplied by
  // the number of stores must not outrun the disk. It keeps limiting from memory, as the store-wide cap.
  'storefront-abandoned-platform': perMinute(STOREFRONT_ABANDONED_PLATFORM_CAPACITY, 'in-process'),
  // Storefront page views and beacons (D3410, D3477): per (store, device) through the order intake's adapter, per buyer
  // address (or per signer and store) through `@RateLimit`, and per store. They answer 429 and fail open: during an
  // outage the visitor buffer drops the hit anyway, so nothing is written unlimited.
  'storefront-track-device': perMinute(STOREFRONT_TRACK_DEVICE_CAPACITY, 'open'),
  'storefront-beacon-device': perMinute(STOREFRONT_BEACON_DEVICE_CAPACITY, 'open'),
  'storefront-visitor-ip': perMinute(STOREFRONT_VISITOR_IP_CAPACITY, 'open'),
  'storefront-visitor-signer': perMinute(STOREFRONT_VISITOR_SIGNER_CAPACITY, 'open'),
  'storefront-visitor-store-all': perMinute(STOREFRONT_VISITOR_STORE_ALL_CAPACITY, 'open'),
  // Every page view of every store (#355), keyed by one platform key: the rows the flush writes stay bounded however
  // many stores a flood spreads over. It fails open: during an outage the buffer drops the hit anyway.
  'storefront-visitor-platform': perMinute(STOREFRONT_VISITOR_PLATFORM_CAPACITY, 'open'),
  // Browser failure reports (#554): they only move a counter that can raise an alert, so they keep limiting.
  'storefront-client-event-ip': {
    capacity: STOREFRONT_CLIENT_EVENT_IP_CAPACITY,
    windowSeconds: STOREFRONT_CLIENT_EVENT_WINDOW_SECONDS,
    outage: 'in-process',
  },
  'storefront-client-event-signer': perMinute(STOREFRONT_CLIENT_EVENT_SIGNER_CAPACITY, 'in-process'),
} as const satisfies Record<string, RateLimitPolicy>;

/** One of the {@link RATE_LIMIT_POLICIES}. */
export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;
