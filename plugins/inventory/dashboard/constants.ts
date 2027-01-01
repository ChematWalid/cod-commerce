import type { PermissionKey } from '@cod/shared';

export const STOCK_KEYS = {
  view: 'inventory.stock.view',
  add: 'inventory.stock.add',
  adjust: 'inventory.stock.adjust',
  export: 'inventory.stock.export',
  import: 'inventory.stock.import',
  stopCounting: 'inventory.stock.stop-counting',
  editLowStock: 'inventory.low-stock.edit',
  viewPrices: 'inventory.buy-prices',
  editPrices: 'inventory.buy-prices.edit',
  viewProducts: 'catalog.products.view',
  viewMissing: 'inventory.missing.view',
  settleMissing: 'inventory.missing.settle',
} as const satisfies Record<string, PermissionKey>;

export const INVENTORY_QUERY_KEY = ['inventory'] as const;
export const SEARCH_DELAY_MS = 300;
export const PRODUCT_MATCHES_LIMIT = 8;
export const SHEET_ROWS_PER_PAGE = 50;

export const STOCK_PAGE_ID = 'inventory-stock';
export const MOVEMENTS_PAGE_ID = 'inventory-movements';
export const STOCK_PAGE_TEST_ID = 'inventory-stock-page';
export const MOVEMENTS_PAGE_TEST_ID = 'inventory-movements-page';
export const TILES_TEST_ID = 'inventory-tiles';
export const PRODUCT_TEST_ID = 'inventory-product';
export const VARIANT_TEST_ID = 'inventory-variant';
export const UNITS_IN_DOUBT_TEST_ID = 'inventory-units-in-doubt';
export const DIALOG_TEST_ID = 'inventory-dialog';
export const ADD_TEST_ID = 'inventory-add';
export const SHEET_TEST_ID = 'inventory-sheet';
export const SHEET_LEFT_OUT_TEST_ID = 'inventory-sheet-left-out';
export const SHEET_RESULT_TEST_ID = 'inventory-sheet-result';
export const MOVEMENT_TEST_ID = 'inventory-movement';
export const MISSING_PAGE_ID = 'inventory-missing';
export const MISSING_PAGE_TEST_ID = 'inventory-missing-page';
export const MISSING_TEST_ID = 'inventory-missing-units';
export const MISSING_TOTAL_TEST_ID = 'inventory-missing-total';
