import { isPublicHttpsUrl } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';

const positive = z.number().int().positive();

const systemsSchema = z.record(
  z.string().min(1),
  z.strictObject({
    /** The merchant's token is sent here. */
    baseUrl: z.string().refine(isPublicHttpsUrl),
    /**
     * Requests per account, shortest window first; the catalogue's own rate counts calls, and one call may make several
     * requests. A bucket lets through its capacity and its refill, so the hour's and the day's are half of what is allowed.
     */
    requestRates: z.array(z.strictObject({ capacity: positive, windowSeconds: positive })).min(1),
    /** The most the carrier collects for one parcel, whole DZD. */
    maxCollect: positive,
    /** The offset of a time the carrier writes without one. */
    utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
    /** The sites a label may be fetched from, without any credential. */
    labelHosts: z.array(z.string().refine((host) => isPublicHttpsUrl(`https://${host}`))).min(1),
  }),
);

/** One company on the Yalidine platform. */
export type YalidineSystem = z.output<typeof systemsSchema>[string];

/** Checks systems data; a bad edit stops the boot. */
export const parseSystems = (data: unknown): Readonly<Record<string, YalidineSystem>> => systemsSchema.parse(data);

/** The systems with a confirmed host, by catalogue key (D5406). */
export const SYSTEMS = parseSystems(systemsData);
