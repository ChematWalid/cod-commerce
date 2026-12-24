const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** How long the carrier's own lists of places, desks and states are kept. */
export const REFERENCE_TTL_MS = 6 * HOUR_MS;
/** The longest page the carrier's searches give. */
export const LIST_PAGE_SIZE = 1_000;
/** More pages of places than the country can fill: the carrier's paging is then not what we think. */
export const LIST_MAX_PAGES = 5;

/** Nobody says how late a create may still land, so an unanswered one is waited out as long as Yalidine's (D5403). */
export const LATE_CREATE_SECONDS = 900;

/** How long one run of a validation goes on moving parcels: a last one may still wait its turn before the call's 30 s. */
export const VALIDATE_RUN_MS = 18 * SECOND_MS;
/** When a validation that ran out of time goes on: our pace is then full again. */
export const VALIDATE_RETRY_SECONDS = 12;

/** The most parcels of one poll that are asked for alone because the search did not list them; the others wait. */
export const UNKNOWN_CHECKS_MAX = 2;

/** How many accounts' lists of places one process keeps. */
export const PLACE_LISTS_MAX = 100;

/** How far a webhook's time may be from ours, so that a recorded one cannot be sent again later. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/** The carrier's names of the two states we put a parcel in; their ids are read from its workflow. */
export const STATE_NAMES = { received: 'commande_recue', ready: 'pret_a_expedier' } as const;

/** Why we or the carrier refused a parcel: fixed codes, since the carrier's own words may quote the buyer. */
export const REJECTION_DETAILS = {
  refused: 'carrier-refused',
  noPrice: 'no-delivery-price',
  notOpen: 'carrier-not-open',
  overMaximum: 'amount-over-maximum',
  originalUnknown: 'original-parcel-unknown',
  stateUnknown: 'parcel-state-unknown',
  placesUnreadable: 'places-unreadable',
} as const;
