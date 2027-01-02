/**
 * Largest body the same-origin relay reads from a browser, room for the widest order that gets a price; past it the read
 * stops and the call is refused (413).
 */
export const RELAY_BODY_LIMIT_BYTES = 68_608;

/** How long each store's province list and wilaya detail stay in the shared cache (D3314). */
export const PROVINCES_CACHE_SECONDS = 60;

/** No intermediary keeps a store api answer: the host decides the store, and a cache keyed by path would mix them. */
export const NO_STORE = 'private, no-store';

/** The statuses the store api relay answers with. */
export const RELAY_STATUS = {
  ok: 200,
  created: 201,
  accepted: 202,
  noContent: 204,
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  payloadTooLarge: 413,
  unsupportedMediaType: 415,
  unprocessable: 422,
  tooManyRequests: 429,
  badGateway: 502,
} as const;

/** The only body type the relay accepts and sends upstream. */
export const JSON_MEDIA_TYPE = 'application/json';

/** Body keys a client could use to name a store; the relay removes them, as the store comes from the host alone. */
export const CLIENT_STORE_KEYS: readonly string[] = ['storeId', 'businessId'];

/** A refusal code the relay passes on: a short stable identifier, never free text. */
export const RELAYED_ERROR_CODE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** The longest wait, in seconds, a relayed `Retry-After` may ask for; a larger or non-integer value is dropped. */
export const RETRY_AFTER_MAX_SECONDS = 3600;

/** A `Retry-After` the relay passes on: whole seconds, no date form. */
export const RETRY_AFTER_SECONDS_PATTERN = /^[1-9][0-9]{0,3}$/;
