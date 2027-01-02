import { z } from 'zod';
import limitsData from './limit-data.json';

const cap = z.number().int().positive();

/** The shape `limit-data.json` must have; checked when the module loads, so a bad edit fails fast. */
const limitsFileSchema = z.strictObject({
  dispatchOrders: cap,
  accountNameMax: cap,
  fieldKeyMax: cap,
  fieldValueMax: cap,
  fields: cap,
  weightKgMax: cap,
  detailMax: cap,
  /** A tracking number, or a carrier's own parcel id. */
  carrierIdMax: cap,
  byHandNoteMax: cap,
  /**
   * How long after a create began the carrier may still make the parcel, so that "no such parcel" proves nothing yet.
   * A call is given up on after 30 s, and a server commonly works on for up to 60 s once its client left.
   */
  createGraceSeconds: cap,
  dispatchGiveUpMinutes: cap,
  dispatchWaitMinutes: cap,
  /** How often one business may have carrier credentials checked. */
  credentialChecks: z.strictObject({ capacity: cap, windowSeconds: cap }),
  /** How often the prices of one account may be asked for by hand. */
  priceSyncs: z.strictObject({ capacity: cap, windowSeconds: cap }),
});

/** The caps of carrier requests, read from `limit-data.json` (data over constants). */
export const CARRIER_LIMITS = limitsFileSchema.parse(limitsData);

const MINUTES_PER_HOUR = 60;
/** How long a dispatch may wait for its turn at the carrier before it ends. */
export const DISPATCH_WAIT_HOURS = CARRIER_LIMITS.dispatchWaitMinutes / MINUTES_PER_HOUR;
