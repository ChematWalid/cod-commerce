// The public entry of the order intake: only the server registers the plugin and runs its channel converge on
// `migrate` (D3407); the spam plugin registers its evaluator in the gate registry (D4501) and reviews holds through
// `HoldReview` (D4500) and reads past orders for its rule backtest through `OrderSamples` (D4606); customers projects
// and shows a buyer through `BuyerOrders` (D4701); the storefront app calls its REST routes through the same-origin relay (ADR 0017) and never
// imports it. Order-ops' infrastructure projects its state changes onto `cod_order` and reads it through the
// projector and the reader (D4100, D4109), re-checks a restored order's stock with the saleable check (D4112), and
// acts only within the order list's reach (`listCallerOf`, `codOrderScopeOf`, D4117).
export { OrderIntakePlugin } from './order-intake.plugin';
// Re-exported so the built `.d.ts` chain loads the `CustomOrderStates` augmentation for packages built against dist.
export { COD_PENDING_STATE } from './infrastructure/vendure/cod-order-process';
// Re-exported for the same reason: order-ops reads `quoteDiscounts`, `quotedUnitPrice` and the gift and add-on fields.
export { isPackContentLine, ORDER_CUSTOM_FIELDS } from './infrastructure/vendure/order-custom-fields';
export type { OrderIntakePluginOptions } from './infrastructure/plugin-options';
export { asOperationContext, type OperationContext } from './domain/ports/operation-context.port';
export { type OrderChannelConvergeFailure, OrderChannelConvergeFailedError } from './domain/errors';
export { FixedOrderLinesError } from './domain/errors';
export {
  type OrderChannelConvergeReport,
  OrderChannelConvergeService,
} from './infrastructure/vendure/order-channel-converge.service';
export { VISITOR_EVENT_SCHEMA } from './infrastructure/visitor-event-schema';
export { VisitorFlushService } from './application/visitor-flush.service';
export type { CodOrderEditFields } from './infrastructure/cod-order-edit.patch';
export type { CodOrderEditSource } from './infrastructure/cod-order-edit.source';
export {
  type CodOrderCancel,
  type CodOrderProjection,
  type CodOrderProjectionOutcome,
  CodOrderProjector,
} from './infrastructure/cod-order.projector';
export {
  type CancelReasonCount,
  type CodOrderHistoryRow,
  type CodOrderLineView,
  type CodOrderPhoneHistory,
  type CodOrderSourceView,
  type CodOrderExportFacts,
  CodOrderReader,
  type CodOrderView,
} from './infrastructure/cod-order.reader';
export type { CodOrderEditItem, CodOrderNewItem, ReadModelScope } from './domain/rows';
// The one writer of what is in an order's packs (D6728): order-ops' edit writes through it, with its own Vendure side.
export { OrderGoodsWriter } from './application/order-goods.writer';
export { SaleableStockCheck, type StockShortage } from './infrastructure/vendure/saleable-stock';
export { HELD_UNITS_SQL, type HeldUnits, heldUnitsOfLines, SOLD_UNITS_SQL } from './infrastructure/vendure/held-units';
export { StockRowLocks } from './infrastructure/vendure/stock-row-locks';
export { VariantStockRules } from './infrastructure/vendure/variant-stock-rules';
export { type OrderUnits, stockUnitsOf } from './domain/stock-units';
export { type ItemWithComponents, type OrderUnit, orderUnitsOf } from './domain/order-units';
export type { OrderLineStock } from './domain/order-line-stock';
export { OrderStockReader } from './infrastructure/order-stock.reader';
export { codOrderScopeOf } from './domain/cod-order-reach';
// The merchant orders list (D4200): order-ops serves `GET /orders` through it.
export { type CodOrderListPageRequest, CodOrderQueryService } from './application/cod-order-query.service';
export type { CodOrderListItem, CodOrderListPage, CodOrderPageInfo } from './domain/cod-order-list';
export type { CodOrderTrackingFilter } from './domain/cod-order-list-filter';
// The list's tab counts (D4213): order-ops serves `GET /orders/counts` through it.
export { type CodOrderCountsRequest, CodOrderCountsReader } from './infrastructure/cod-order-counts.reader';
export type { CodOrderTabCount, CodOrderTabCounts } from './domain/cod-order-counts';
// The list's refusals, which order-ops answers with its own codes.
export {
  CodOrderCursorInvalidError,
  CodOrderStoreRefusedError,
  StockWarningsRefusedError,
} from './domain/cod-order-list';
export { CodOrderFilterInvalidError } from './domain/cod-order-list-filter';
// An order's search text (D4205): P4.S3 rebuilds it when an edit changes the buyer or the products.
export { type SearchTextFacts, searchTextOf } from './domain/cod-order-record';
export { listCallerOf } from './api/list-caller';
// A merchant's order (D4110): the duplicate reads its source order and places through the intake transaction.
export { type DashboardPlacedOrder, DashboardOrderPlacer } from './infrastructure/dashboard-order.placer';
/** Places the order of a parcel its carrier turned out to have, from what it was sent with. */
export { FoundOrderPlacer, type PlacedFoundOrder } from './application/found-order.placer';
export { LinkedOrdersWriter } from './infrastructure/linked-orders.writer';
export { sentItemsOf, sentUnitsOf } from './domain/sent-order';
// What carriers send of an order (P5.S1, #509): never read the buyer from the Vendure order.
export {
  type CodOrderDispatchGoods,
  type CodOrderDispatchItem,
  CodOrderDispatchReader,
  type CodOrderForDispatch,
  type CodOrderPlace,
  variantKeyOf,
} from './infrastructure/cod-order-dispatch.reader';
// Carriers' writes of an order's carrier and its dispatch copies (P5.S1, D5119).
export { CodOrderCarrierWriter, type CodOrderDispatch } from './infrastructure/cod-order-carrier.writer';
export {
  CodOrderTrackingWriter,
  type CodOrderTrackingCopy,
  type StageBeforeEnd,
} from './infrastructure/cod-order-tracking.writer';
export { CodPayments } from './infrastructure/vendure/cod-payments';
// Returns' read of an order and its lines, and the link between an order and its exchange (P5.S3).
export { CodOrderReturnsReader, type ReturnableOrder } from './infrastructure/cod-order-returns.reader';
export { CodOrderGoodsWriter } from './infrastructure/cod-order-goods.writer';
export { CodOrderLocks } from './infrastructure/cod-order-locks';
export {
  type CarrierHeldCash,
  CodOrderCashReader,
  type HeldCashTotals,
  type HeldOrderPage,
  type HeldOrdersWindow,
  type HeldOrderWithoutEnd,
  type HeldTotalsWindow,
  type RoadCash,
} from './infrastructure/cod-order-cash.reader';
export {
  type AcceptedUnits,
  CodOrderAcceptanceWriter,
  type StandingAcceptance,
} from './infrastructure/cod-order-acceptance.writer';
export { firstOrdersSql } from './infrastructure/first-orders.sql';
export { CodOrderRefundsReader, type RefundOrder } from './infrastructure/cod-order-refunds.reader';
export { type ProductAd, ProductAdIdsReader } from './infrastructure/product-ad-ids.reader';
export { CodOrderPayoutWriter } from './infrastructure/cod-order-payout.writer';
export type { HeldOrder } from './domain/held-cash';
export { CodOrderReturnsWriter } from './infrastructure/cod-order-returns.writer';
export { type CodOrderCopy, type CodOrderCopyLine, CodOrderCopyReader } from './infrastructure/cod-order-copy.reader';
export type { DashboardOrder, DashboardOrderLine } from './domain/dashboard-order';
export { type DashboardOrderRefusal, DashboardOrderRefusedError } from './domain/errors';
export type { SpamGate } from './domain/spam-gate';
export { SpamGateRegistry } from './infrastructure/spam-gate.registry';
export { OrdersInDoubtRegistry } from './infrastructure/orders-in-doubt.registry';
export { HoldReview } from './application/hold-review';
export { type OrderSample, type OrderSampleQuery, OrderSamples } from './infrastructure/order-samples.repository';
// Distribution's writes and reads of an order's assignee (P4.S4, D4403); order-ops' creator row (D4412) writes
// through the writer.
export {
  type CodOrderAssigneeChange,
  type CodOrderAssignOutcome,
  type CodOrderReclaimMark,
  CodOrderAssignmentWriter,
} from './infrastructure/cod-order-assignment.writer';
export {
  type AssignmentFacts,
  CodOrderAssignmentReader,
  type ReclaimCandidate,
} from './infrastructure/cod-order-assignment.reader';
export {
  type BuyerAddress,
  type BuyerOrderPage,
  type BuyerOrderQuery,
  BuyerOrders,
  type BuyerOrderView,
  type BuyerStats,
} from './infrastructure/buyer-orders.reader';
// The pieces of the orders list the returns list is built of (P5.S3): its reach, search, filters and cursor.
export { decodeCodOrderCursor, encodeCodOrderCursor, type CodOrderListScope } from './domain/cod-order-list';
export { listFilterOf } from './domain/cod-order-list-filter';
export { LIST_ALIAS, listFilterWhere, searchClauses } from './infrastructure/cod-order-list.filters';
export { inScope } from './infrastructure/cod-order-list.repository';
export { orderCountsSql } from './infrastructure/profit/order-counts.sql';
export { campaignOfAdSql, orderOriginsSql } from './infrastructure/profit/order-origins.sql';
export { orderUnitsWorthSql } from './infrastructure/profit/order-units-worth.sql';
export { productOrdersSql } from './infrastructure/profit/product-orders.sql';
export { soldGoodsSql } from './infrastructure/profit/sold-goods.sql';
