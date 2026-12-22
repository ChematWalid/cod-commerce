import { z } from 'zod';
import catalogueData from '../data/catalogue.json';

const names = z.strictObject({ ar: z.string().min(1), en: z.string().min(1) });
const key = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const positive = z.number().int().positive();

/** The shape `data/catalogue.json` must have (D5102): no status, which the registered adapters decide. */
const catalogueSchema = z
  .strictObject({
    families: z.array(
      z.strictObject({
        key,
        names,
        systems: z
          .array(
            z.strictObject({
              key,
              names,
              /** Calls per account (D5114); null for a system that calls no API. */
              rateLimit: z.strictObject({ capacity: positive, windowSeconds: positive }).nullable(),
            }),
          )
          .min(1),
      }),
    ),
  })
  .refine(({ families }) => isUnique(families) && isUnique(families.flatMap((family) => family.systems)), {
    message: 'a family or system key is listed twice',
  });

const isUnique = (items: readonly { readonly key: string }[]): boolean =>
  new Set(items.map((item) => item.key)).size === items.length;

/** The carrier families and their systems. */
export type CarrierCatalogue = z.output<typeof catalogueSchema>;
/** One system of the catalogue. */
export type CarrierSystem = CarrierCatalogue['families'][number]['systems'][number];

/** Checks catalogue data; a bad edit stops the boot. */
export const parseCatalogue = (data: unknown): CarrierCatalogue => catalogueSchema.parse(data);

/** The carriers a business can connect, now or later. */
export const CARRIER_CATALOGUE = parseCatalogue(catalogueData);

/** The catalogue's system `system`, or undefined when it lists none by that key. */
export const carrierSystemOf = (
  system: string,
  catalogue: CarrierCatalogue = CARRIER_CATALOGUE,
): CarrierSystem | undefined =>
  catalogue.families.flatMap((family) => family.systems).find((candidate) => candidate.key === system);
