import { type CarrierRows, UNKNOWN_ROWS } from './carriers-sweep';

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
