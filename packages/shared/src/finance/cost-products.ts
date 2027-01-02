import { z } from 'zod';
import { PRODUCT_SEARCH_MAX } from '../catalog/constants';
import { isCleanLine } from '../collections/fields';
import { idSchema } from '../ids/id-schema';
import { pageFields } from './fields';

/** `q` is part of a product's name, none for every product; `storeId` keeps to one store. */
export const costProductsQuerySchema = z.strictObject({
  q: z.string().trim().max(PRODUCT_SEARCH_MAX).refine(isCleanLine).optional(),
  storeId: idSchema.optional(),
  ...pageFields,
});

/** A product a cost or ad spend may be for: what names it, and nothing of its price or stock. */
export interface CostProductView {
  readonly id: string;
  readonly name: string;
  readonly storeId: string;
}

export interface CostProductsView {
  readonly rows: readonly CostProductView[];
  readonly nextCursor: string | null;
}
