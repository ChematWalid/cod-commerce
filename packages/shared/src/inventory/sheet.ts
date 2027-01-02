import { z } from 'zod';
import { IMPORT_FORMATS } from '../catalog-import/constants';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_SHEET_MAX_ROWS } from './limits';

/** The columns of a stock sheet, export and import alike; `price` needs buy prices, `location` the locations. */
export const STOCK_SHEET_COLUMNS = [
  'variant_id',
  'sku',
  'name',
  'location',
  'quantity',
  'low_quantity',
  'price',
] as const;
export type StockSheetColumn = (typeof STOCK_SHEET_COLUMNS)[number];

/**
 * Why a row of a sheet is left out. `not-a-whole-number`: the cell in `column` needs the digits 0 to 9 and no separator,
 * as 1000. `stock-moved`: the stock is no longer what the member saw in the preview. `held-elsewhere`: the store's other
 * locations hold more than the new total leaves.
 */
export const STOCK_ROW_PROBLEMS = [
  'not-found',
  'sku-ambiguous',
  'named-twice',
  'pack',
  'not-a-whole-number',
  'quantity',
  'low-quantity',
  'price',
  'order-being-sent',
  'order-waiting',
  'order-in-doubt',
  'order-unconfirmed',
  'shipment-unfinished',
  'stock-moved',
  'held-elsewhere',
  'location-not-found',
  'location-ambiguous',
  'figures-differ',
] as const;
export type StockRowProblem = (typeof STOCK_ROW_PROBLEMS)[number];

const ETAG_MAX_LENGTH = 128;
const VERSION_MAX_LENGTH = 32;

export const stockExportQuerySchema = z.strictObject({ format: z.enum(IMPORT_FORMATS).default('csv') });

const SEEN_KEY_SEPARATOR = ':';
const seenStockKeySchema = z.string().refine((key) => {
  const [variantId, locationId, ...more] = key.split(SEEN_KEY_SEPARATOR);
  const isLocation = locationId === undefined || idSchema.safeParse(locationId).success;
  return coreIdSchema.safeParse(variantId).success && isLocation && more.length === 0;
});
/** What a previewed change is known by in `seen`. */
export type SeenStockKey = z.output<typeof seenStockKeySchema>;
export const seenStockKeyOf = ({
  variantId,
  locationId,
}: {
  readonly variantId: string;
  readonly locationId?: string;
}): SeenStockKey => (locationId === undefined ? variantId : `${variantId}${SEEN_KEY_SEPARATOR}${locationId}`);

/**
 * `seen` holds the `version` of each change the member saw in the preview. One request applies a part of the sheet;
 * `after` is the `nextAfter` of the answer before, and every request sends the whole `seen`.
 */
export const confirmStockSheetBodySchema = z.strictObject({
  etag: z.string().min(1).max(ETAG_MAX_LENGTH),
  seen: z
    .record(seenStockKeySchema, z.string().max(VERSION_MAX_LENGTH))
    .refine((seen) => Object.keys(seen).length <= STOCK_SHEET_MAX_ROWS),
  after: z.int().min(0).default(0),
});
export type ConfirmStockSheetBody = z.output<typeof confirmStockSheetBodySchema>;

export interface StockSheetUpload {
  readonly importId: string;
  readonly uploadUrl: string;
  readonly method: 'PUT';
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresAt: string;
}

export interface StockSheetRow {
  readonly row: number;
  readonly variantId: string | null;
  readonly sku: string;
  readonly name: string;
  readonly location?: string;
}

/** `quantity` is null for a variant that is not counted yet; `price` needs `inventory.buy-prices`. */
export interface StockFigures {
  readonly quantity: number | null;
  readonly lowQuantity: number | null;
  readonly price?: number | null;
}

export interface StockSheetChange extends StockSheetRow {
  readonly variantId: string;
  readonly locationId?: string;
  readonly now: StockFigures;
  readonly next: StockFigures;
  readonly version: string;
}

/**
 * `column` is the cell that is no number; `products` are the ones in a refused pack; `orderNumber` is the order that holds a
 * count up, when the member may see it.
 */
export interface StockSheetProblem extends StockSheetRow {
  readonly problem: StockRowProblem;
  readonly column?: StockSheetColumn;
  readonly products?: readonly { readonly productId: string; readonly name: string }[];
  readonly orderNumber?: string | null;
}

/**
 * `unchangedCount` rows say what the stock already is: confirming them changes nothing and is not a stock count.
 * `keptLowQuantityCount` rows have an empty `low_quantity` where a level is set: the level stays.
 */
export interface StockSheetPreview {
  readonly importId: string;
  readonly etag: string;
  readonly unchangedCount: number;
  readonly keptLowQuantityCount: number;
  readonly changes: readonly StockSheetChange[];
  readonly problems: readonly StockSheetProblem[];
}

/**
 * What one request did with its part of the sheet; the rows in `problems` changed nothing. While `nextAfter` is a number
 * the next request goes on from it, and `leftCount` changes are left; null: the sheet is done and its file is deleted.
 */
export interface StockSheetResult {
  readonly appliedCount: number;
  readonly leftCount: number;
  readonly nextAfter: number | null;
  readonly unchangedCount: number;
  readonly problems: readonly StockSheetProblem[];
}
