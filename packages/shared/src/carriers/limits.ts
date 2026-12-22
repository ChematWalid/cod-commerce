import { z } from 'zod';
import limitsData from './limits.json';

const cap = z.number().int().positive();

/** The shape `limits.json` must have; checked when the module loads, so a bad edit fails fast. */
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
});

/** The caps of carrier requests, read from `limits.json` (data over constants). */
export const CARRIER_LIMITS = limitsFileSchema.parse(limitsData);
