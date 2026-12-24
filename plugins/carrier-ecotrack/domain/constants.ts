const SECOND_MS = 1_000;
const HOUR_MS = 3_600 * SECOND_MS;

/** How long the carrier's own lists of wilayas and communes are kept. */
export const REFERENCE_TTL_MS = 6 * HOUR_MS;
/** The most answers one process keeps, all accounts together. */
export const CACHE_MAX_ENTRIES = 2_000;

/** How long one request may wait for its turn, before the call is put off instead. */
export const PACE_MAX_WAIT_MS = 5 * SECOND_MS;
/** How long an account is left alone after a "too many requests" that names no usable delay. */
export const HOLD_DEFAULT_SECONDS = 30;
/** The longest delay believed: the carrier's longest limit is a day's. */
export const HOLD_MAX_SECONDS = 86_400;

/** Nobody says how late a create may still land, so an unanswered one is waited out for longer than usual (D5403). */
export const LATE_CREATE_SECONDS = 900;

/** Pages of the carrier's parcel list one search reads, 40 parcels each: about what the pace allows in one call. */
export const FIND_MAX_PAGES = 15;
/** How long the validation right after a create may take; the create is out, so its answer must not be lost. */
export const VALIDATE_WAIT_MS = 10 * SECOND_MS;
/** Requests one reading of statuses may make when the carrier refuses a batch for one of its numbers. */
export const STATUS_REQUESTS_MAX = 10;
/** Numbers missing from an answer that one reading asks for alone. */
export const UNKNOWN_CHECKS_MAX = 2;

/** The longest text the carrier takes in one field of a parcel. */
export const PAYLOAD_TEXT_MAX = 255;

/** What we read of an answer at most: the merchant chooses the server, so it may be a hostile one. */
export const ANSWER_LIMITS = {
  /** Parcels in one answer; also the most the carrier takes in one request. */
  parcels: 100,
  /** Rows of a list of places or prices. */
  rows: 100,
  /** The latest remarks read of one parcel. */
  remarks: 10,
  /** Refused fields of one parcel, and messages of one field. */
  errors: 50,
  /** A name, a reference or a message, in characters. */
  text: 500,
  /** A price, a postal code or a phone, in characters. */
  shortText: 20,
} as const;

/** What the carrier says of a token that will not work, or that the company does not let in. */
export const TOKEN_REFUSALS = ['INVALID_TOKEN', 'TOKEN_NOT_ALLOWED'] as const;
/** The carrier's list goes back 90 days by default, so an older parcel cannot be proven absent; 10 days are margin. */
export const SEARCH_MAX_DAYS = 80;

/** The carrier's own error codes (API-SOURCE.md). */
export const ERROR_CODES = { notChangeable: 10_001, wilayaNotServed: 10_002 } as const;

/** Why we or the carrier refused a parcel: fixed codes, since the carrier's own words may quote the buyer. */
export const REJECTION_DETAILS = {
  refused: 'carrier-refused',
  cancelled: 'parcel-cancelled',
  notOpen: 'carrier-not-open',
  placesUnreadable: 'places-unreadable',
} as const;

/** The platform meter every plugin's signals go to (ADR 0015). */
export const METER_NAME = 'cod-platform';
/** Answers and places we could not use, by system, operation and problem. */
export const PROBLEMS_METRIC = 'carrier_adapter_problems_total';
