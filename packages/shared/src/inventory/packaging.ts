import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { isCleanLine } from '../delivery/schema-parts';
import { coreIdSchema } from '../ids/id-schema';
import { adjustmentFields, isAChangeOrACount, isReceivedAsMore } from './api';
import { PACKAGING_NAME_MAX, PACKAGING_PRODUCTS_MAX, STOCK_QUANTITY_MAX } from './limits';

export const PACKAGING_ROUTES = {
  all: '/inventory/packages',
  one: '/inventory/packages/:id',
  adjust: '/inventory/packages/adjust/:id',
} as const;

const unitsSchema = z.int().min(0).max(STOCK_QUANTITY_MAX);
const nameSchema = z.string().trim().min(1).max(PACKAGING_NAME_MAX).refine(isCleanLine);
const linkedProductsSchema = z
  .array(coreIdSchema)
  .max(PACKAGING_PRODUCTS_MAX)
  .refine((ids) => new Set(ids).size === ids.length);

export const createPackagingBodySchema = z.strictObject({
  name: nameSchema,
  price: moneySchema.optional(),
  lowQuantity: unitsSchema.nullable().default(null),
  productIds: linkedProductsSchema.default([]),
  quantity: unitsSchema.default(0),
  isAlreadyPaid: z.boolean().default(false),
});
export type PackagingDetails = z.output<typeof createPackagingBodySchema>;

export const updatePackagingBodySchema = z
  .strictObject({
    name: nameSchema.optional(),
    price: moneySchema.nullable().optional(),
    lowQuantity: unitsSchema.nullable().optional(),
    productIds: linkedProductsSchema.optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((change) => Object.keys(change).length > 0);
export type PackagingChange = z.output<typeof updatePackagingBodySchema>;

export const adjustPackagingBodySchema = z
  .strictObject(adjustmentFields)
  .refine(isAChangeOrACount)
  .refine(isReceivedAsMore);
export type AdjustPackagingBody = z.output<typeof adjustPackagingBodySchema>;

/** A packaging of a store; `available` and `damaged` may be below 0, and `price` needs `inventory.buy-prices`. */
export interface PackagingView {
  readonly id: string;
  readonly name: string;
  readonly isArchived: boolean;
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly available: number;
  readonly transit: number;
  readonly delivered: number;
  readonly damaged: number;
  readonly lowQuantity: number | null;
  readonly isLow: boolean;
  readonly price?: number | null;
}
