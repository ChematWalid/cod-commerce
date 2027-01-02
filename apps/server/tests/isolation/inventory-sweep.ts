import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_KEY_HEADER, INVENTORY_ERROR_CODES as C } from '@cod/shared';
import { type CarrierRows, type Refusal, type SweptCarrierRoute, UNKNOWN_ROWS } from './carriers-sweep';

export interface InventoryRows extends CarrierRows {
  readonly itemId: string;
  readonly entryId: string;
  readonly entryRecordedAt: string;
  readonly variantId: string;
  readonly optionItemId: string;
  readonly otherVariantId: string;
  readonly productId: string;
  readonly storeId: string;
  readonly locationId: string;
  readonly packagingId: string;
  readonly sheetId: string;
  readonly missingId: string;
  readonly soldVariantId: string;
}

export const UNKNOWN_INVENTORY_ROWS: InventoryRows = {
  ...UNKNOWN_ROWS,
  itemId: '9007199254740901',
  entryId: '9007199254740913',
  entryRecordedAt: '2026-12-31T23:00:00.000Z',
  variantId: '999999992',
  optionItemId: '9007199254740915',
  otherVariantId: '999999991',
  productId: '999999993',
  storeId: '9007199254740903',
  locationId: '9007199254740905',
  packagingId: '9007199254740911',
  sheetId: '9007199254740907',
  missingId: '9007199254740909',
  soldVariantId: '999999993',
};

export type Route = SweptCarrierRoute<InventoryRows>;

export const NOT_THEIR_STORE: Refusal = { status: 403, code: C.STORE_STOCK_FORBIDDEN };
export const NOTHING: Refusal = { status: 200, empty: true };
export const NO_SHEET: Refusal = { status: 404, code: C.SHEET_NOT_FOUND };
export const NO_ITEM: Refusal = { status: 404, code: C.ITEM_NOT_FOUND };
export const NO_ENTRY: Refusal = { status: 404, code: C.ENTRY_NOT_FOUND };
export const NO_MISSING_UNITS: Refusal = { status: 404, code: C.MISSING_NOT_FOUND };
export const NO_SOLD_GOODS: Refusal = { status: 404, code: C.ORDER_COSTS_NOT_FOUND };
export const NO_LOCATION: Refusal = { status: 404, code: C.LOCATION_NOT_FOUND };
export const NO_PACKAGING: Refusal = { status: 404, code: C.PACKAGING_NOT_FOUND };
export const NO_PACKAGED_PRODUCT: Refusal = { status: 404, code: C.PACKAGING_PRODUCT_NOT_FOUND };
export const NOT_A_FIELD: Refusal = { status: 422, code: C.INVALID_INPUT };

export const keyed = () => ({ headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } });
