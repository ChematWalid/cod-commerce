import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { coreIdSchema } from '../ids/id-schema';
import { asksOneWay, type StockPageInfo, stockPageSizeSchema, stockStoresSchema } from './stock-list';

export const missingCostsQuerySchema = z
  .strictObject({
    storeIds: stockStoresSchema,
    after: coreIdSchema.optional(),
    before: coreIdSchema.optional(),
    limit: stockPageSizeSchema,
  })
  .refine(asksOneWay);

/** `seen` is the number of orders without a buy price the member saw. */
export const fillOrderCostsBodySchema = z.strictObject({
  variantId: coreIdSchema,
  unitCost: moneySchema,
  seen: z.int().min(1),
});
export type FillOrderCostsBody = z.output<typeof fillOrderCostsBodySchema>;

/** A variant that left with orders without a buy price; `price` is the one it has now, null for a variant that is not counted. */
export interface MissingCostView {
  readonly storeId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly name: string;
  readonly sku: string;
  readonly orders: number;
  readonly units: number;
  readonly isCounted: boolean;
  readonly price: number | null;
}

export interface MissingCostsPage {
  readonly items: readonly MissingCostView[];
  readonly pageInfo: StockPageInfo;
}
