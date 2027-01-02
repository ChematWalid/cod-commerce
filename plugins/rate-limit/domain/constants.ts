const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 3600;
const DAY_SECONDS = 86_400;

/** Failures per minute one account (or one account-and-IP pair) may cause before the bucket is empty (D29). */
export const ACCOUNT_CAPACITY = 10;
/** Requests per minute one client IP may make to an account-facing endpoint; high for shared mobile networks (D29). */
export const IP_CAPACITY = 60;
/**
 * Reads per minute one client IP may make of the public wilaya list (D3117): a buyer's page reads the list and a
 * wilaya or two, behind shared mobile addresses; the storefront server reads the signed route, which is not limited.
 */
export const PROVINCES_IP_CAPACITY = 120;
/** Webhook subscription checks per minute from one IP (D5413): a carrier sends one per webhook a merchant adds. */
export const WEBHOOK_SUBSCRIPTION_IP_CAPACITY = 60;
/** Sign-ups per hour from one IP (D29). */
export const REGISTER_IP_CAPACITY = 20;

/** Invitations one business may send per hour (D205: the platform must not be a mail relay). */
export const TEAM_INVITE_BUSINESS_CAPACITY = 100;
/** Invitations, or resends, one administrator may send per hour (D205). */
export const TEAM_ACTOR_MAIL_CAPACITY = 30;

/** Media uploads one business may make per hour: the shared bucket must not be filled by one business (D2138). */
export const CATALOG_MEDIA_BUSINESS_CAPACITY = 1000;
/** Media uploads one administrator may make per hour (D2138). */
export const CATALOG_MEDIA_ACTOR_CAPACITY = 120;

/** Live previews of a collection rule one administrator may run per minute: each one matches the whole store (D2338). */
export const COLLECTIONS_PREVIEW_ACTOR_CAPACITY = 30;
/** Reads of the collection condition builder's options one administrator may make per minute (D2338). */
export const COLLECTIONS_RULE_OPTIONS_ACTOR_CAPACITY = 30;
/** Collections one administrator may have worked out per minute while typing: each reads every order the carrier holds. */
export const FINANCE_PREVIEW_ACTOR_CAPACITY = 60;
export const FINANCE_COLLECTION_ACTOR_CAPACITY = 60;
/** Product searches one administrator may run per minute in a cost or ad spend form: each typing pause sends one. */
export const FINANCE_PRODUCT_SEARCH_ACTOR_CAPACITY = 120;
/** Spam rule backtests one client address may run per minute: each replays a draft over 500 orders (D4614). */
export const SPAM_BACKTEST_IP_CAPACITY = 30;
/**
 * Upsell options and re-price previews one client address may ask for per minute: an options list prices up to six
 * carts with the engine (D4304); an office of agents shares one address, so the budget is wide.
 */
export const ORDER_REPRICE_IP_CAPACITY = 120;
/** Customers exports one client address may ask for per minute: each reads up to 10,000 rows into a file (D4721). */
export const CUSTOMERS_EXPORT_IP_CAPACITY = 10;
/** Stock exports one client address may ask for per minute: each reads up to 10,000 rows into a file. */
export const INVENTORY_EXPORT_IP_CAPACITY = 10;
/** Steps of a stock sheet one client address may send per minute: a sheet of 1,000 rows takes 12. */
export const INVENTORY_IMPORT_IP_CAPACITY = 60;
/** Customer blocks and unblocks one client address may send per minute: each may cancel orders one by one (D4721). */
export const CUSTOMERS_BLOCK_IP_CAPACITY = 30;

/** Spreadsheet import steps (upload, analyze, preview, confirm) per hour: each parses a file in the API (D2217). */
export const CATALOG_IMPORT_ACTOR_CAPACITY = 30;
export const CATALOG_IMPORT_BUSINESS_CAPACITY = 200;
/** Exports one business may start per hour; each writes a file to the private bucket (D2217). */
export const CATALOG_EXPORT_BUSINESS_CAPACITY = 120;
/** Order exports one business may start per hour; each counts up to 20 001 orders and writes a file (D4209). */
export const ORDER_EXPORT_BUSINESS_CAPACITY = 120;
/** Label PDFs one business may ask for per hour, often one parcel each; each is a job on the shared worker (D5217). */
export const PARCEL_LABELS_BUSINESS_CAPACITY = 600;
/** Link imports and AI polish per hour; each fetches a remote page or calls a model (D2217). */
export const CATALOG_SCRAPE_ACTOR_CAPACITY = 60;
export const CATALOG_SCRAPE_BUSINESS_CAPACITY = 300;
/** Bulk edits per hour; each may write up to 500 products (D2217). */
export const CATALOG_BULK_EDIT_ACTOR_CAPACITY = 120;
export const CATALOG_BULK_EDIT_BUSINESS_CAPACITY = 600;
/** Pack price previews one administrator may ask for per hour, as the editor recomputes (D2217). */
export const CATALOG_PACK_PREVIEW_ACTOR_CAPACITY = 600;

/**
 * Storefront server renders one signing key may make per minute for one store (D3213): signed catalog reads that
 * name no buyer, mostly cached. Every storefront instance shares the store's bucket instead of the buyers'
 * per-address ones, and each store has its own, so one flooded store cannot starve the others.
 */
export const STOREFRONT_RENDER_CAPACITY = 6000;
/**
 * Public storefront catalog reads one buyer address may make per minute (D3213): list, product, collection and
 * search pages behind the storefront's cache, so a real buyer never comes near it.
 */
export const STOREFRONT_READ_IP_CAPACITY = 600;
/**
 * Storefront quotes (shipping and cart, D3302) one buyer address may ask for per minute: each one reads the DB and is
 * never cached, and a buyer's form asks again on every change (debounced), behind shared mobile addresses.
 */
export const STOREFRONT_QUOTE_IP_CAPACITY = 120;
/**
 * Storefront quotes per minute of one store whose signed request names no buyer address (D3302): every buyer of the
 * store shares this bucket then, and each store has its own.
 */
export const STOREFRONT_QUOTE_STORE_CAPACITY = 3000;
/**
 * Order submits per minute from one device in one store (D3410, system-design L397): a buyer re-tries a few times at
 * most. Over it the intake is held for review, never answered 429.
 */
export const STOREFRONT_INTAKE_DEVICE_CAPACITY = 5;
/**
 * Order submits per minute from one buyer address in one store (D3410): high, since a carrier NAT pool shares one
 * address during an ad spike (system-design L373). Over it the intake is held, never answered 429.
 */
export const STOREFRONT_INTAKE_IP_CAPACITY = 60;
/** Order submits per minute in one store, all buyers together (D3410); over it the intake is held, never 429. */
export const STOREFRONT_INTAKE_STORE_CAPACITY = 300;
/**
 * Abandoned-checkout sends per minute from one buyer address (D3422): the form sends once per debounced change of its
 * name, phone, wilaya or commune, so a real buyer sends a handful. Over it the send answers 429.
 */
export const STOREFRONT_ABANDONED_IP_CAPACITY = 30;
/**
 * Abandoned-checkout sends per minute of one store whose signed request names no buyer address: every buyer of the
 * store shares this bucket then, and each store has its own (the `storefront-quote-store` pattern, D3302).
 */
export const STOREFRONT_ABANDONED_STORE_CAPACITY = 3000;
/**
 * Abandoned-checkout sends per minute into one store, all buyers and addresses together (D3471): device ids are the
 * client's choice and the address bucket can be multiplied with proxies, so this caps the rows one store can be
 * flooded with. Ten a second is far above a real store's unsubmitted forms.
 */
export const STOREFRONT_ABANDONED_STORE_ALL_CAPACITY = 600;
/**
 * Abandoned-checkout sends per minute into the whole platform, every store together (#355): each send can write a row
 * kept 90 days, so this bounds how fast the shared Postgres disk can be filled through every store at once. Five
 * stores at their own cap reach it; a real platform's unsubmitted forms stay far below.
 */
export const STOREFRONT_ABANDONED_PLATFORM_CAPACITY = 3000;
/**
 * Storefront page views per minute from one device in one store (D3410): one per page the buyer opens, so a real buyer
 * never comes near it. Over it the track answers 429.
 */
export const STOREFRONT_TRACK_DEVICE_CAPACITY = 30;
/** Live beacons per minute from one device in one store (D3410): the page sends one every 30 seconds while visible. */
export const STOREFRONT_BEACON_DEVICE_CAPACITY = 6;
/**
 * Browser failure reports (#554): per buyer address and 15 minutes, low enough that one address cannot raise the
 * alert's 10 by itself; per minute and store when the signature names no buyer.
 */
export const STOREFRONT_CLIENT_EVENT_IP_CAPACITY = 5;
export const STOREFRONT_CLIENT_EVENT_WINDOW_SECONDS = 900;
export const STOREFRONT_CLIENT_EVENT_SIGNER_CAPACITY = 600;
/**
 * Page views and beacons per minute from one buyer address (D3410): high, since a carrier NAT pool shares one address
 * during an ad spike and every open page beacons twice a minute.
 */
export const STOREFRONT_VISITOR_IP_CAPACITY = 1200;
/**
 * Page views and beacons per minute of one store whose signed request names no buyer address: every buyer of the store
 * shares this bucket then, and each store has its own (the `storefront-quote-store` pattern, D3302).
 */
export const STOREFRONT_VISITOR_SIGNER_CAPACITY = 30_000;
/**
 * Page views and beacons per minute into one store, all devices and addresses together (D3477): device ids are the
 * client's choice and the address bucket can be multiplied with proxies, so this caps what one store's live set and the
 * beacon stream take from it. Fifteen thousand visitors on one store's pages at once still fit.
 */
export const STOREFRONT_VISITOR_STORE_ALL_CAPACITY = 30_000;
/**
 * Page views per minute into the whole platform, every store together (#355): each one becomes a `visitor_event` row
 * and may create a `visitor_session` row, so this bounds the rows the flush writes. It stays under what the flush
 * drains (40 batches of 500 every 30 s), so the shared stream cannot pile up behind a flood.
 */
export const STOREFRONT_VISITOR_PLATFORM_CAPACITY = 30_000;
/** What a signed request without a client address is keyed by, before its key id (D3213). */
export const INTERNAL_CLIENT_KEY_PREFIX = 'internal:';

/** Wrong or right code guesses per day one account may make, whatever the resends (D44). */
export const OTP_DAILY_CAPACITY = 50;

export const DAY_WINDOW_SECONDS = DAY_SECONDS;
export const MINUTE_WINDOW_SECONDS = MINUTE_SECONDS;
export const HOUR_WINDOW_SECONDS = HOUR_SECONDS;

/** The first lockout of a key lasts this long; every further one doubles (D29). */
export const LOCKOUT_INITIAL_SECONDS = MINUTE_SECONDS;
/** Each lockout of a key lasts this many times the previous one. */
export const LOCKOUT_GROWTH_FACTOR = 2;
/** No lockout lasts longer than this. */
export const LOCKOUT_MAX_SECONDS = HOUR_SECONDS;
/** How long a key remembers its last lockout after it ended, so a repeat offender keeps doubling. */
export const LOCKOUT_MEMORY_SECONDS = HOUR_SECONDS;

export const MS_PER_SECOND = 1000;

/** The GraphQL `extensions.code` of an over-limit answer (D30). */
export const RATE_LIMITED_CODE = 'RATE_LIMITED';

/** Valkey key prefix of every limiter key. */
export const KEY_PREFIX = 'rl';

/** What the limiter keys a request by when the client address cannot be read at all. */
export const UNKNOWN_CLIENT = 'unknown';

/** The meter the platform's metrics live on, and the counter of limiter decisions per policy (ADR 0015, S5). */
export const RATE_LIMIT_METER_NAME = 'cod-platform';
export const RATE_LIMIT_DECISIONS_METRIC = 'rate_limit_decisions_total';
/** Decisions of a policy that allows everything while Valkey is unreachable. */
export const RATE_LIMIT_FAILOPEN_METRIC = 'rate_limit_failopen_total';
