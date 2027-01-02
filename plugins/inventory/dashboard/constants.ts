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
  viewLocations: 'inventory.locations.view',
  manageLocations: 'inventory.locations.manage',
  transfer: 'inventory.stock.transfer',
  viewPackaging: 'inventory.packaging.view',
  editPackaging: 'inventory.packaging.edit',
  adjustPackaging: 'inventory.packaging.adjust',
  viewMissing: 'inventory.missing.view',
  settleMissing: 'inventory.missing.settle',
} as const satisfies Record<string, PermissionKey>;
export type StockKey = (typeof STOCK_KEYS)[keyof typeof STOCK_KEYS];

export const INVENTORY_QUERY_KEY = ['inventory'] as const;
export const STOCK_COUNT_QUERY_KEY = ['inventory-count'] as const;
export const UNPICKED_LOCATION = 'unpicked';
export const SEARCH_DELAY_MS = 300;
export const SHEET_ROWS_PER_PAGE = 50;

export const STOCK_PAGE_ID = 'inventory-stock';
export const MOVEMENTS_PAGE_ID = 'inventory-movements';
export const STOCK_PAGE_TEST_ID = 'inventory-stock-page';
export const MOVEMENTS_PAGE_TEST_ID = 'inventory-movements-page';
export const TILES_TEST_ID = 'inventory-tiles';
export const PRODUCT_TEST_ID = 'inventory-product';
export const PLACE_TEST_ID = 'inventory-place';
export const LOCATIONS_PAGE_ID = 'inventory-locations';
export const LOCATIONS_PAGE_TEST_ID = 'inventory-locations-page';
export const LOCATION_TEST_ID = 'inventory-location';

export const PACKAGING_PAGE_ID = 'inventory-packaging';
export const PACKAGING_PAGE_TEST_ID = 'inventory-packaging-page';
export const PACKAGING_TEST_ID = 'inventory-package';

export const PACKAGING_ACTION_IDS = {
  adjust: 'inventory.adjust',
  edit: 'inventory.packaging-edit',
  archive: 'inventory.packaging-archive',
  restore: 'inventory.packaging-restore',
} as const;

export const KIND_LABEL_IDS = {
  warehouse: 'inventory.kind-warehouse',
  shop: 'inventory.kind-shop',
  carrier_hub: 'inventory.kind-carrier-hub',
} as const;

export const LOCATION_ACTION_IDS = {
  edit: 'inventory.location-edit',
  default: 'inventory.location-make-default',
  consolidate: 'inventory.location-consolidate',
  close: 'inventory.location-close',
  reopen: 'inventory.location-reopen',
} as const;

export const LOCATION_CONFIRMS = {
  default: {
    route: 'makeDefault',
    bodyId: 'inventory.location-default-body',
    doneId: 'inventory.location-made-default',
  },
  close: { route: 'close', bodyId: 'inventory.location-close-body', doneId: 'inventory.location-was-closed' },
  reopen: { route: 'reopen', bodyId: 'inventory.location-reopen-body', doneId: 'inventory.location-reopened' },
} as const;
export const VARIANT_TEST_ID = 'inventory-variant';
export const UNITS_IN_DOUBT_TEST_ID = 'inventory-units-in-doubt';
export const COUNT_QUESTION_TEST_ID = 'inventory-count-question';
export const DIALOG_TEST_ID = 'inventory-dialog';
export const ADD_TEST_ID = 'inventory-add';
export const SHEET_TEST_ID = 'inventory-sheet';
export const SHEET_LEFT_OUT_TEST_ID = 'inventory-sheet-left-out';
export const SHEET_RESULT_TEST_ID = 'inventory-sheet-result';
export const MOVEMENT_TEST_ID = 'inventory-movement';
export const BUY_PRICES_PAGE_ID = 'inventory-buy-prices';
export const BUY_PRICES_PAGE_TEST_ID = 'inventory-buy-prices-page';
export const UNPRICED_TEST_ID = 'inventory-unpriced';
export const MISSING_PAGE_ID = 'inventory-missing';
export const MISSING_PAGE_TEST_ID = 'inventory-missing-page';
export const MISSING_TEST_ID = 'inventory-missing-units';
export const MISSING_TOTAL_TEST_ID = 'inventory-missing-total';
