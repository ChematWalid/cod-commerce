import { z } from 'zod';
import { isCleanLine } from '../delivery/schema-parts';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { WILAYA_CODES, type WilayaCode } from '../wilayas/wilayas';
import { LOCATION_ADDRESS_MAX, LOCATION_NAME_MAX, STOCK_QUANTITY_MAX } from './limits';

export const LOCATION_ROUTES = {
  all: '/inventory/locations',
  one: '/inventory/locations/:id',
  makeDefault: '/inventory/locations/:id/default',
  close: '/inventory/locations/:id/close',
  reopen: '/inventory/locations/:id/reopen',
  transfer: '/inventory/transfers',
  consolidate: '/inventory/locations/consolidate',
} as const;

export const LOCATION_KINDS = ['warehouse', 'shop', 'carrier_hub'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

const lineOf = (max: number) => z.string().trim().min(1).max(max).refine(isCleanLine);

export const createLocationBodySchema = z.strictObject({
  name: lineOf(LOCATION_NAME_MAX),
  kind: z.enum(LOCATION_KINDS),
  wilayaCode: z.enum(WILAYA_CODES).nullable(),
  address: lineOf(LOCATION_ADDRESS_MAX).nullable(),
  shipsFromHere: z.boolean(),
});
export type LocationDetails = z.output<typeof createLocationBodySchema>;

export const updateLocationBodySchema = createLocationBodySchema
  .partial()
  .refine((change) => Object.keys(change).length > 0);
export type LocationChange = z.output<typeof updateLocationBodySchema>;

export const transferStockBodySchema = z
  .strictObject({
    variantId: coreIdSchema,
    fromLocationId: idSchema,
    toLocationId: idSchema,
    quantity: z.int().min(1).max(STOCK_QUANTITY_MAX),
  })
  .refine(({ fromLocationId, toLocationId }) => fromLocationId !== toLocationId);
export type TransferStockBody = z.output<typeof transferStockBodySchema>;

export const consolidateStockBodySchema = z.strictObject({ toLocationId: idSchema });
export type ConsolidateStockBody = z.output<typeof consolidateStockBodySchema>;

/** The answer to one step of bringing all stock into one location: how many products still have units elsewhere. */
export interface ConsolidateStockView {
  readonly left: number;
}

/** A stock location of a store; units no other location holds are at the one that `holdsRest`. */
export interface LocationView {
  readonly id: string;
  readonly name: string;
  readonly kind: LocationKind;
  readonly wilayaCode: WilayaCode | null;
  readonly address: string | null;
  readonly shipsFromHere: boolean;
  readonly isDefault: boolean;
  readonly holdsRest: boolean;
  readonly isOpen: boolean;
}

/** Inventory provides the count under this token and the metrics plugin reads it, so neither imports the other. */
export const LOCATIONS_SHORT_SOURCE = 'LocationsShortSource';

export interface LocationsShortSource {
  countShort(): Promise<number>;
}
