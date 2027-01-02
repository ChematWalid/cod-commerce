import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_BATCH_MAX, STOCK_COUNT_ANSWERS_MAX, STOCK_NOTE_MAX, STOCK_QUANTITY_MAX } from './limits';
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
  moveToOption: '/inventory/:id/move-to-option',
  one: '/inventory/:id',
  count: '/inventory/:id/count',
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

const shipmentAnswersSchema = z
  .array(z.strictObject({ shipmentId: coreIdSchema, isCounted: z.boolean() }))
  .max(STOCK_COUNT_ANSWERS_MAX)
  .refine((answers) => new Set(answers.map(({ shipmentId }) => shipmentId)).size === answers.length);

/** `shipments` answers every question of `count`: whether its units are in the number. */
export const adjustStockBodySchema = z
  .strictObject({ ...adjustmentFields, ...atLocation, shipments: shipmentAnswersSchema.optional() })
  .refine(({ shipments, reason }) => shipments === undefined || isCountReason(reason))
  .refine(isAChangeOrACount)
  .refine(isReceivedAsMore);
export type AdjustStockBody = z.output<typeof adjustStockBodySchema>;

/** Units of one location that are another option of the same product from now on; damaged ones stay damaged. */
export const moveToOptionBodySchema = z
  .strictObject({ toVariantId: coreIdSchema, quantity: unitsSchema, damaged: unitsSchema.default(0), ...atLocation })
  .refine(({ quantity, damaged }) => quantity + damaged > 0);
export type MoveToOptionBody = z.output<typeof moveToOptionBodySchema>;

/** The buy prices two options have, told with a refused move to who may see them; null is no price. */
export interface OptionPrices {
  readonly from: number | null;
  readonly to: number | null;
}

export const editStockItemBodySchema = z
  .strictObject({ price: moneySchema.optional(), lowQuantity: unitsSchema.nullable().optional() })
  .refine(({ price, lowQuantity }) => price !== undefined || lowQuantity !== undefined);

export const stockCountQuerySchema = z.strictObject(atLocation);

/** A box packed for a parcel nobody confirmed; `orderNumber` is null for an order the caller may not see. */
export interface StockCountQuestion {
  readonly shipmentId: string;
  readonly units: number;
  readonly orderNumber: string | null;
  readonly packedAt: string;
  readonly company: string;
}

/** What a count at one location needs to know; `onHand` needs `inventory.stock.view`. `awaitingPickup` units left the books and may still stand here. */
export interface StockCountView {
  readonly questions: readonly StockCountQuestion[];
  readonly awaitingPickup: number;
  readonly onHand?: number;
}

/** Units off the shelf that the carrier may have: a count asks whether they are in its number (6d-1). `orderNumber` is null for an order the caller may not see, and for one without a number. */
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
