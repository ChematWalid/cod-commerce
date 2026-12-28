import { z } from 'zod';
import { IMPORT_FORMATS } from '../catalog-import/constants';
import { coreIdSchema } from '../ids/id-schema';
import { STOCK_SHEET_MAX_ROWS } from './limits';

/** The columns of a stock sheet, export and import alike; `price` only for a member who sees buy prices. */
export const STOCK_SHEET_COLUMNS = ['variant_id', 'sku', 'name', 'quantity', 'low_quantity', 'price'] as const;
export type StockSheetColumn = (typeof STOCK_SHEET_COLUMNS)[number];

/** Why a row of a sheet is left out; `stock-moved`: the stock is no longer what the member saw in the preview. */
export const STOCK_ROW_PROBLEMS = [
  'not-found',
  'sku-ambiguous',
  'named-twice',
  'pack',
  'quantity',
  'low-quantity',
  'price',
  'order-being-sent',
  'shipment-unfinished',
  'stock-moved',
] as const;
export type StockRowProblem = (typeof STOCK_ROW_PROBLEMS)[number];

const ETAG_MAX_LENGTH = 128;
const VERSION_MAX_LENGTH = 32;

export const stockExportQuerySchema = z.strictObject({ format: z.enum(IMPORT_FORMATS).default('csv') });

/** `seen` holds the `version` of each change the member saw in the preview, by variant. */
export const confirmStockSheetBodySchema = z.strictObject({
  etag: z.string().min(1).max(ETAG_MAX_LENGTH),
  seen: z
    .record(coreIdSchema, z.string().max(VERSION_MAX_LENGTH))
    .refine((seen) => Object.keys(seen).length <= STOCK_SHEET_MAX_ROWS),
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
}

/** `quantity` is null for a variant that is not counted yet; `price` needs `inventory.buy-prices`. */
export interface StockFigures {
  readonly quantity: number | null;
  readonly lowQuantity: number | null;
  readonly price?: number | null;
}

export interface StockSheetChange extends StockSheetRow {
  readonly variantId: string;
  readonly now: StockFigures;
  readonly next: StockFigures;
  readonly version: string;
}

/** `products` are the ones in a refused pack; `orderNumber` is the order that holds a count up, when the member may see it. */
export interface StockSheetProblem extends StockSheetRow {
  readonly problem: StockRowProblem;
  readonly products?: readonly { readonly productId: string; readonly name: string }[];
  readonly orderNumber?: string | null;
}

export interface StockSheetPreview {
  readonly importId: string;
  readonly etag: string;
  readonly unchangedCount: number;
  readonly changes: readonly StockSheetChange[];
  readonly problems: readonly StockSheetProblem[];
}

/** What a confirmed sheet did; the rows in `problems` changed nothing. */
export interface StockSheetResult {
  readonly appliedCount: number;
  readonly unchangedCount: number;
  readonly problems: readonly StockSheetProblem[];
}
