const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** How long the carrier's own lists of wilayas and communes are kept. */
export const REFERENCE_TTL_MS = 6 * HOUR_MS;

/** How long one call goes on before its order is sent, or goes on reading histories; it is cut off at 30 s. */
export const RUN_MS = 15 * SECOND_MS;
/** The parcels of one poll: one request each, so that all fit in {@link RUN_MS} at a second and a half an answer. */
export const POLL_BATCH_SIZE = 10;
/** When a dispatch that ran out of time before its order was sent goes on. */
export const PRODUCTS_RETRY_SECONDS = 5;

/** Nobody says how late a create may still land, so an unanswered one is waited out for longer than usual. */
export const LATE_CREATE_SECONDS = 900;

/** The documented `delivery_type` of each of ours. */
export const DELIVERY_TYPES = { home: 1, desk: 2 } as const;
/** The documented `source` of an order made through the API. */
export const ORDER_SOURCE = 4;

/** The status of an order that is out with a driver. */
export const SHIPPED = 31;
/** The status of a cancelled order, and of one that comes back. */
export const ABORTED = 50;
/** The one abort reason the documentation shows; it does not say what it means. */
export const ABORT_REASON = 21;

/** Why we or the carrier refused a parcel: fixed codes, since the carrier's own words may quote the buyer. */
export const REJECTION_DETAILS = {
  refused: 'carrier-refused',
  notOpen: 'carrier-not-open',
  overWeight: 'weight-over-maximum',
  placesUnreadable: 'places-unreadable',
  storeUnknown: 'carrier-store-unknown',
  productNotMade: 'carrier-product-not-made',
} as const;
