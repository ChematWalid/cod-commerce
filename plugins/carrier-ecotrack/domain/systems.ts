import type { CarrierAccountView } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';
import { BASE_URL_FIELD, originOfUrl } from './base-url';

const positive = z.number().int().positive();

const systemsSchema = z.record(
  z.string().min(1),
  z.strictObject({
    /** The merchant's token is sent here; null when the merchant types the address. */
    origin: z
      .string()
      .refine((origin) => originOfUrl(origin) === origin)
      .nullable(),
    /**
     * Requests per account, shortest window first; the catalogue's own rate counts calls, and one call may make several
     * requests. A bucket lets through its capacity and its refill, so the hour's and the day's are half of what is allowed.
     */
    requestRates: z.array(z.strictObject({ capacity: positive, windowSeconds: positive })).min(1),
    /** The offset of a time the carrier writes without one. */
    utcOffset: z.string().regex(/^[+-]\d{2}:\d{2}$/),
  }),
);

/** One company on the Ecotrack platform. */
export type EcotrackSystem = z.output<typeof systemsSchema>[string];

/** Checks systems data; a bad edit stops the boot. */
export const parseSystems = (data: unknown): Readonly<Record<string, EcotrackSystem>> => systemsSchema.parse(data);

/** The systems of the platform, by catalogue key (D5509). */
export const SYSTEMS = parseSystems(systemsData);

/** The https origin an account's requests go to, or null when its address is unusable. */
export const originOf = (
  { origin }: Pick<EcotrackSystem, 'origin'>,
  config: CarrierAccountView['config'],
): string | null => origin ?? originOfUrl(config[BASE_URL_FIELD] ?? '');
