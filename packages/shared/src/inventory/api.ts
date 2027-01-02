import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_BATCH_MAX, STOCK_NOTE_MAX, STOCK_QUANTITY_MAX } from './limits';
import { isCountReason, MANUAL_STOCK_REASONS } from './reasons';

/** The inventory routes under the Vendure server; `:id` is a counted item's, a stock entry's, a sheet's, or that of units a return missed. */
export const INVENTORY_ROUTES = {
  list: '/inventory',
  summary: '/inventory/summary',
  history: '/inventory/history',
  export: '/inventory/export',
  imports: '/inventory/imports',
  previewImport: '/inventory/imports/:id/preview',
  confirmImport: '/inventory/imports/:id/confirm',
  batch: '/inventory/batch',
  add: '/inventory/add/:id',
  correctEntry: '/inventory/entries/:id/correct',
  adjust: '/inventory/adjust/:id',
  one: '/inventory/:id',
  stopCounting: '/inventory/untrack/:id',
  missing: '/inventory/missing',
  settleMissing: '/inventory/missing/:id/settle',
  missingOrderCosts: '/inventory/order-costs/missing',
  fillOrderCosts: '/inventory/order-costs/fill',
} as const;

const unitsSchema = z.int().min(0).max(STOCK_QUANTITY_MAX);
/** Where the units are; the store's default location when it is not named. */
const atLocation = { locationId: idSchema.optional() };
const receivedGoods = {
  quantity: unitsSchema,
  lowQuantity: unitsSchema.optional(),
  price: moneySchema.optional(),
};

export const stockNoteSchema = z.string().trim().min(1).max(STOCK_NOTE_MAX);

const alreadyPaidSchema = z.boolean().default(false);

const stockRowSchema = z.strictObject({ variantId: coreIdSchema, ...receivedGoods });
const namesEachVariantOnce = (rows: readonly { readonly variantId: string }[]): boolean =>
  new Set(rows.map(({ variantId }) => variantId)).size === rows.length;

export const addStockBatchBodySchema = z.strictObject({
  inventories: z.array(stockRowSchema).min(1).max(STOCK_BATCH_MAX).refine(namesEachVariantOnce),
  ...atLocation,
  isAlreadyPaid: alreadyPaidSchema,
});
export type AddStockBatchBody = z.output<typeof addStockBatchBodySchema>;
export type AddStockRow = z.output<typeof stockRowSchema>;

export const addStockBodySchema = z.strictObject({
  ...receivedGoods,
  quantity: unitsSchema.min(1),
  ...atLocation,
  isAlreadyPaid: alreadyPaidSchema,
});

/** `recordedAt` is the entry's own, as the history tells it; `units` is how many really came. */
export const correctEntryBodySchema = z.strictObject({
  recordedAt: z.iso.datetime({ offset: true }),
  units: unitsSchema,
});

export const adjustmentFields = {
  delta: z.int().min(-STOCK_QUANTITY_MAX).max(STOCK_QUANTITY_MAX),
  reason: z.enum(MANUAL_STOCK_REASONS),
  note: stockNoteSchema.optional(),
  isAlreadyPaid: alreadyPaidSchema,
};

interface AdjustedUnits {
  readonly delta: number;
  readonly reason: (typeof MANUAL_STOCK_REASONS)[number];
}
export const isAChangeOrACount = ({ delta, reason }: AdjustedUnits): boolean => delta !== 0 || isCountReason(reason);
export const isReceivedAsMore = ({ delta, reason }: AdjustedUnits): boolean => reason !== 'received' || delta > 0;

export const adjustStockBodySchema = z
  .strictObject({ ...adjustmentFields, ...atLocation })
  .refine(isAChangeOrACount)
  .refine(isReceivedAsMore);
export type AdjustStockBody = z.output<typeof adjustStockBodySchema>;

export const editStockItemBodySchema = z
  .strictObject({ price: moneySchema.optional(), lowQuantity: unitsSchema.nullable().optional() })
  .refine(({ price, lowQuantity }) => price !== undefined || lowQuantity !== undefined);

/** Units off the shelf that the carrier may have: whoever finds them counts them too (6c-22). `orderNumber` is null for an order the caller may not see, and for one without a number. */
export interface UnitsInDoubtView {
  readonly units: number;
  readonly orderNumber: string | null;
}

/** A counted item as its caller may see it: levels need `inventory.stock.view`, `price` needs `inventory.buy-prices`. */
export interface StockItemView {
  readonly id: string;
  readonly variantId: string;
  readonly onHand?: number;
  readonly allocated?: number;
  readonly sellable?: number;
  readonly damaged?: number;
  readonly lowQuantity?: number | null;
  readonly price?: number | null;
  /** Seen with the levels; absent when no unit is in doubt. */
  readonly inDoubt?: readonly UnitsInDoubtView[];
}
