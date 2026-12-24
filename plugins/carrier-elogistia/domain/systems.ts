import { isPublicHttpsUrl } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';

const positive = z.number().int().positive();

const systemsSchema = z.strictObject({
  elogistia: z.strictObject({
    /** The merchant's key is sent here. */
    baseUrl: z.string().refine(isPublicHttpsUrl),
    /** Per account. A bucket lets through its capacity and its refill, so it holds half of the documented 100 a minute. */
    requestRates: z.array(z.strictObject({ capacity: positive, windowSeconds: positive })).min(1),
    /** The offset of a time, which the carrier writes without one. */
    utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
    /** Parcels per status request, few enough to ask for each alone after a 404; the carrier documents no maximum. */
    trackingBatch: positive,
  }),
});

/** How Elogistia is reached; a bad edit of the data stops the boot. */
export const ELOGISTIA_SYSTEM = systemsSchema.parse(systemsData).elogistia;
