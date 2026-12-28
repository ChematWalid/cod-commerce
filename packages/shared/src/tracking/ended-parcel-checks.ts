import { z } from 'zod';
import data from './ended-parcel-checks-data.json';

const positive = z.number().int().positive();

/** How often, and for how long, a carrier is asked about a parcel that ended. */
export const ENDED_PARCEL_CHECKS = z.strictObject({ everySeconds: positive, forDays: positive }).parse(data);
