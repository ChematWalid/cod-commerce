// The public entry of returns (P5.S3): the server registers the plugin.
export { ReturnsPlugin } from './returns.plugin';
export {
  RETURNED_STOCK_REGISTRAR,
  type ReturnedStock,
  type ReturnedStockRegistrar,
} from './domain/ports/returned-stock.port';
export { refusedOnTheWaySql } from './infrastructure/refused-on-the-way.sql';
export { PAGE_TEST_ID as RETURNS_PAGE_TEST_ID } from './dashboard/constants';
