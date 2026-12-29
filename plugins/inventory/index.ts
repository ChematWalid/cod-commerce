export { InventoryPlugin } from './inventory.plugin';
export { INVENTORY_MOVEMENT_SCHEMA } from './infrastructure/inventory-movement-schema';
export type { InventoryTotals, StockTotal } from './domain/inventory-totals';
export { InventoryTotalsReader } from './infrastructure/inventory-totals.reader';
export { type OrderCost, OrderCostsReader } from './infrastructure/order-costs.reader';
export { StockItemLookup } from './infrastructure/stock-item.lookup';
export {
  MOVEMENTS_PAGE_TEST_ID as INVENTORY_MOVEMENTS_PAGE_TEST_ID,
  STOCK_PAGE_TEST_ID as INVENTORY_STOCK_PAGE_TEST_ID,
} from './dashboard/constants';
