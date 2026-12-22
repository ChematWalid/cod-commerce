import { isPublicHttpsUrl } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';

const positive = z.number().int().positive();

const systemsSchema = z.record(
  z.string().min(1),
  z.strictObject({
    /** The merchant's token is sent here. */
    baseUrl: z.string().refine(isPublicHttpsUrl),
    /** Requests per account; the catalogue's own rate counts calls, and one call may make several requests. */
    requestRate: z.strictObject({ capacity: positive, windowSeconds: positive }),
    /** The most the carrier collects for one parcel, whole DZD. */
    maxCollect: positive,
  }),
);

/** One company on the Yalidine platform. */
export type YalidineSystem = z.output<typeof systemsSchema>[string];

/** Checks systems data; a bad edit stops the boot. */
export const parseSystems = (data: unknown): Readonly<Record<string, YalidineSystem>> => systemsSchema.parse(data);

/** The systems with a confirmed host, by catalogue key (D5406). */
export const SYSTEMS = parseSystems(systemsData);
