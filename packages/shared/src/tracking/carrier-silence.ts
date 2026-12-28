import { z } from 'zod';
import data from './carrier-silence-days.json';
import { ENDED_PARCEL_CHECKS } from './ended-parcel-checks';

const SECONDS_PER_DAY = 86_400;
const days = z.number().int().positive();
const min = Math.floor(ENDED_PARCEL_CHECKS.everySeconds / SECONDS_PER_DAY) + 1;

/** How many days without news a carrier's own end stays closed to staff: the default and what a business may choose. */
export const CARRIER_SILENCE_DAYS = z
  .strictObject({ default: days.min(min), max: days })
  .refine((limits) => limits.default <= limits.max)
  .transform((limits) => ({ ...limits, min }))
  .parse(data);
