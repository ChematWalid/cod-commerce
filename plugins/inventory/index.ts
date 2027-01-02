export { InventoryPlugin } from './inventory.plugin';
export { INVENTORY_MOVEMENT_SCHEMA } from './infrastructure/inventory-movement-schema';
export type { InventoryTotals, StockTotal } from './domain/inventory-totals';
export { InventoryTotalsReader } from './infrastructure/inventory-totals.reader';
export { type OrderCost, OrderCostsReader } from './infrastructure/order-costs.reader';
export { MOVEMENT_PLACES_ADD_UP_SQL } from './infrastructure/locations/movement-places-add-up';
export { STORE_FIRST_LOCATION_SQL } from './infrastructure/locations/store-first-location';
export { goodsCostSql } from './infrastructure/profit/goods-cost.sql';
export { lostUnitsSql } from './infrastructure/profit/lost-units.sql';
export { missingUnitsSql } from './infrastructure/profit/missing-units.sql';
export { neverFoundSql } from './infrastructure/profit/never-found.sql';
export { stockChangesSql } from './infrastructure/profit/stock-changes.sql';
export { stockLostSql } from './infrastructure/profit/stock-lost.sql';
export { packagingCostSql } from './infrastructure/packaging/packaging-cost.sql';
export { StockItemLookup } from './infrastructure/stock-item.lookup';
export {
  BUY_PRICES_PAGE_TEST_ID as INVENTORY_BUY_PRICES_PAGE_TEST_ID,
  MISSING_PAGE_TEST_ID as INVENTORY_MISSING_PAGE_TEST_ID,
  MOVEMENTS_PAGE_TEST_ID as INVENTORY_MOVEMENTS_PAGE_TEST_ID,
  PACKAGING_PAGE_TEST_ID as INVENTORY_PACKAGING_PAGE_TEST_ID,
  STOCK_PAGE_TEST_ID as INVENTORY_STOCK_PAGE_TEST_ID,
} from './dashboard/constants';
