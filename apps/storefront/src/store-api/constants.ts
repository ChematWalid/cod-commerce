/** Largest body the same-origin relay reads from a browser; past it the read stops and the call is refused (413). */
export const RELAY_BODY_LIMIT_BYTES = 32_768;

/** How long each store's province list and wilaya detail stay in the shared cache (D3314). */
export const PROVINCES_CACHE_SECONDS = 60;

/** No intermediary keeps a store api answer: the host decides the store, and a cache keyed by path would mix them. */
export const NO_STORE = 'private, no-store';

/** The statuses the store api relay answers with. */
export const RELAY_STATUS = {
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  payloadTooLarge: 413,
  unsupportedMediaType: 415,
  unprocessable: 422,
  badGateway: 502,
} as const;

/** The only body type the relay accepts and sends upstream. */
export const JSON_MEDIA_TYPE = 'application/json';

/** Body keys a client could use to name a store; the relay removes them, as the store comes from the host alone. */
export const CLIENT_STORE_KEYS: readonly string[] = ['storeId', 'businessId'];

/** A refusal code the relay passes on: a short stable identifier, never free text. */
export const RELAYED_ERROR_CODE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * The api path the order relay calls. Interim until P3.S4 defines the order intake route; until then the storefront
 * answers `/api/store/orders` locally with the mock (D3309).
 */
export const ORDERS_UPSTREAM_PATH = '/store/orders';

/** The refusal code of a draft the local order mock cannot read (D3309); the live intake owns its own codes. */
export const MOCK_INVALID_ORDER_CODE = 'order.invalid-draft';

/** A quote token the local order mock answers with 409 and a fresh quote, so the "total changed" path can be run. */
export const MOCK_MISMATCH_TOKEN = 'mismatch';

/** The prefix of the ids the local order mock makes up, so a mock order can never pass for a real one. */
export const MOCK_ORDER_ID_PREFIX = 'mock-';

/** The status of a draft the order intake accepted. */
export const ORDER_CREATED_STATUS = 201;
