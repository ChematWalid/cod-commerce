/** Longest value of one attribution field (a UTM parameter, the referrer or the ad id), after trimming (D3420). */
export const ATTRIBUTION_FIELD_MAX = 200;

/** Longest Turnstile token a draft may carry; Cloudflare's tokens are far shorter (D3413). */
export const TURNSTILE_TOKEN_MAX = 2048;

/** Cloudflare's Turnstile token alphabet (base64url and dots); blank is allowed and reads as no token (D3413). */
export const TURNSTILE_TOKEN_PATTERN = /^[A-Za-z0-9._-]*$/;

/** Size of the widest order request whose cart gets a price: what the relay and the intake spool are sized for. */
export const WIDEST_ORDER_BYTES = 67_924;

/** Longest storefront path a visitor event or a live beacon may report. */
export const PATH_MAX = 512;

/** Where an order came from; the server sets it from the route, never the client (D3402). */
export const ORDER_CHANNELS = ['storefront', 'dashboard', 'integration'] as const;

/** One of the {@link ORDER_CHANNELS}. */
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

/** A quote hash: the lowercase hex SHA-256 of the quote token (D3409). */
export const QUOTE_HASH_PATTERN = /^[0-9a-f]{64}$/;

/**
 * The largest commune code an abandoned checkout stores: its `communeOns` column is a Postgres `integer`, as
 * `cod_order`'s, so a longer digit string is refused at the contract (400), never at the insert (500). Real ONS codes
 * are four to six digits.
 */
export const COMMUNE_ONS_MAX = 2_147_483_647;
