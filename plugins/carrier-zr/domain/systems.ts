import { isPublicHttpsUrl } from '@cod/shared';
import { z } from 'zod';
import systemsData from '../data/systems.json';

const positive = z.number().int().positive();
const rates = z.array(z.strictObject({ capacity: positive, windowSeconds: positive })).min(1);

const systemsSchema = z.record(
  z.string().min(1),
  z
    .strictObject({
      /** The merchant's key is sent here. */
      baseUrl: z.string().refine(isPublicHttpsUrl),
      /** Requests per account, creates left out; a bucket lets through its capacity and its refill. */
      requestRates: rates,
      /** Bulk creates per account: the carrier counts them apart. */
      createRates: rates,
      /** The most the carrier collects for one parcel, whole DZD. */
      maxCollect: positive,
      /** How many cm³ weigh one kilogram; an assumption, since the carrier publishes none (API-SOURCE.md). */
      volumetricCm3PerKg: positive,
    })
    // A bucket is known by its window alone, so two of one length would be one bucket.
    .refine(({ requestRates, createRates }) => {
      const windows = [...requestRates, ...createRates].map(({ windowSeconds }) => windowSeconds);
      return new Set(windows).size === windows.length;
    }),
);

/** What the adapter is told about the carrier's system. */
export type ZrSystem = z.output<typeof systemsSchema>[string];

/** Checks systems data; a bad edit stops the boot. */
export const parseSystems = (data: unknown): Readonly<Record<string, ZrSystem>> => systemsSchema.parse(data);

/** The systems of this plugin, by catalogue key. */
export const SYSTEMS = parseSystems(systemsData);
