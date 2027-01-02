// The public entry of returns (P5.S3): the server registers the plugin.
export { ReturnsPlugin } from './returns.plugin';
export {
  type AwaitedGoods,
  RETURNED_STOCK_REGISTRAR,
  type ReturnedStock,
  type ReturnedStockRegistrar,
} from './domain/ports/returned-stock.port';
/** What a business owes the buyers of its returned goods, worked out anew on each read. */
export { type ReturnRefund, ReturnRefunds } from './application/return-refunds';
export { refusedOnTheWaySql } from './infrastructure/refused-on-the-way.sql';
export { creditMovesSql } from './infrastructure/profit/credit-moves.sql';
export { creditPaidSql } from './infrastructure/profit/credit-paid.sql';
export { processedReturnsSql } from './infrastructure/profit/processed-returns.sql';
export { replacedUnitsSql } from './infrastructure/profit/replaced-units.sql';
export { returnedUnitsSql } from './infrastructure/profit/returned-units.sql';
export { PAGE_TEST_ID as RETURNS_PAGE_TEST_ID } from './dashboard/constants';
