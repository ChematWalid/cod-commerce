import { z } from 'zod';
import data from './carrier-silence-days.json';

const days = z.number().int().positive();

/** How many days without news a carrier's own end stays closed to staff: the default and what a business may choose. */
export const CARRIER_SILENCE_DAYS = z
  .strictObject({ default: days, min: days, max: days })
  .refine((limits) => limits.min <= limits.default && limits.default <= limits.max)
  .parse(data);
