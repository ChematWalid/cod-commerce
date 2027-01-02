import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { isReportRange } from '../finance/profit-report';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { asksOneWay, type StockPageInfo, stockPageSizeSchema, stockStoresSchema } from './stock-list';

interface AskedDays {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

const asksNoDaysOrARange = ({ from, to }: AskedDays): boolean =>
  from === undefined || to === undefined ? from === to : isReportRange({ from, to });

/** With days, only what the profit report of those days counts as free. */
export const missingCostsQuerySchema = z
  .strictObject({
    storeIds: stockStoresSchema,
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    after: coreIdSchema.optional(),
    before: coreIdSchema.optional(),
    limit: stockPageSizeSchema,
  })
  .refine(asksOneWay)
  .refine(asksNoDaysOrARange);

const filledFields = { unitCost: moneySchema, seen: z.int().min(1), storeId: idSchema.optional() };

/** `seen` is the `missing` the member saw; the open store when none is named. */
export const fillOrderCostsBodySchema = z.union([
  z.strictObject({ variantId: coreIdSchema, ...filledFields }),
  z.strictObject({ packagingId: idSchema, ...filledFields }),
]);
export type FillOrderCostsBody = z.output<typeof fillOrderCostsBodySchema>;

interface MissingCost {
  readonly storeId: string;
  readonly storeName: string;
  readonly name: string;
  readonly orders: number;
  /** Lost, damaged or given away on the shelf, less those put back. */
  readonly lostUnits: number;
  /** How many orders and changes of the shelf lack the price. */
  readonly missing: number;
  readonly price: number | null;
  readonly mayFill: boolean;
}

/** A variant sold or lost without a buy price; `price` is the one it has now, null for a variant that is not counted. */
export interface MissingCostView extends MissingCost {
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly sku: string;
  readonly units: number;
  readonly isCounted: boolean;
}

/** Packaging used or lost without a buy price; `price` is the one it has now. */
export interface MissingPackagingCostView extends MissingCost {
  readonly packagingId: string;
}

/** `packagings` are all there are, on every page. */
export interface MissingCostsPage {
  readonly items: readonly MissingCostView[];
  readonly packagings: readonly MissingPackagingCostView[];
  readonly pageInfo: StockPageInfo;
}

export const MISSING_BUY_PRICES_PATH = '/inventory/buy-prices';
