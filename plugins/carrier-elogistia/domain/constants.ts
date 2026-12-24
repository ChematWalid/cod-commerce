const HOUR_MS = 3_600_000;

/** The catalogue key. */
export const SYSTEM = 'elogistia';

/** How long the carrier's own lists of communes and desks are kept. */
export const REFERENCE_TTL_MS = 6 * HOUR_MS;

/** Nobody says how late a create may still land, so an unanswered one is waited out for longer than usual (D5403). */
export const LATE_CREATE_SECONDS = 900;

/** The value of `status` that cancels a parcel. */
export const CANCEL_STATUS = '2';

/** The wilaya whose communes are read to check a key. */
export const CHECK_WILAYA = 16;

/** Why we or the carrier refused a parcel: fixed codes, since the carrier's own words may quote the buyer. */
export const REJECTION_DETAILS = {
  missingParameter: 'carrier-missing-parameter',
  notOpen: 'carrier-not-open',
  placesUnreadable: 'places-unreadable',
} as const;
