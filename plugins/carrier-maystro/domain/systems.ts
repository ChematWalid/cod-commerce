import { isPublicHttpsUrl } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';

const positive = z.number().int().positive();
/** The merchant's token is sent here. */
const host = z.string().refine(isPublicHttpsUrl);

const systemsSchema = z.record(
  z.string().min(1),
  z.strictObject({
    baseUrl: host,
    /** The documentation gives the create and the history of an order on a host of their own. */
    ordersBaseUrl: host,
    /** Requests per account on both hosts together; the carrier documents no limit, so this is our own caution. */
    requestRates: z.array(z.strictObject({ capacity: positive, windowSeconds: positive })).min(1),
    /** The heaviest parcel the carrier takes. */
    maxWeightGrams: positive,
  }),
);

/** How Maystro is reached. */
export type MaystroSystem = z.output<typeof systemsSchema>[string];

/** Checks systems data; a bad edit stops the boot. */
export const parseSystems = (data: unknown): Readonly<Record<string, MaystroSystem>> => systemsSchema.parse(data);

/** The one system, by catalogue key. */
export const SYSTEMS = parseSystems(systemsData);
