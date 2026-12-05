// The public entry of the order intake: only the server registers the plugin and runs its channel converge on
// `migrate` (D3407); the spam plugin registers its evaluator in the gate registry (D4501) and reviews holds through
// `HoldReview` (D4500) and reads past orders for its rule backtest through `OrderSamples` (D4606); the storefront app calls its REST routes through the same-origin relay (ADR 0017) and never
// imports it. Order-ops' infrastructure projects its state changes onto `cod_order` and reads it through the
// projector and the reader (D4100, D4109), re-checks a restored order's stock with the saleable check (D4112), and
// acts only within the order list's reach (`listCallerOf`, `codOrderScopeOf`, D4117).
export { OrderIntakePlugin } from './order-intake.plugin';
// Re-exported so the built `.d.ts` chain loads the `CustomOrderStates` augmentation for packages built against dist.
export { COD_PENDING_STATE } from './infrastructure/vendure/cod-order-process';
// Re-exported for the same reason: order-ops reads `quoteDiscounts`, `quotedUnitPrice` and the gift and add-on fields.
export { ORDER_CUSTOM_FIELDS } from './infrastructure/vendure/order-custom-fields';
export type { OrderIntakePluginOptions } from './infrastructure/plugin-options';
export { asOperationContext, type OperationContext } from './domain/ports/operation-context.port';
export { type OrderChannelConvergeFailure, OrderChannelConvergeFailedError } from './domain/errors';
export {
  type OrderChannelConvergeReport,
  OrderChannelConvergeService,
} from './infrastructure/vendure/order-channel-converge.service';
export { VISITOR_EVENT_SCHEMA } from './infrastructure/visitor-event-schema';
export { VisitorFlushService } from './application/visitor-flush.service';
export {
  type CodOrderCancel,
  type CodOrderEditFields,
  type CodOrderProjection,
  type CodOrderProjectionOutcome,
  CodOrderProjector,
} from './infrastructure/cod-order.projector';
export {
  type CancelReasonCount,
  type CodOrderEditSource,
  type CodOrderHistoryRow,
  type CodOrderLineView,
  type CodOrderPhoneHistory,
  type CodOrderSourceView,
  CodOrderReader,
  type CodOrderView,
} from './infrastructure/cod-order.reader';
export type { CodOrderEditItem, ReadModelScope } from './domain/rows';
export { SaleableStockCheck } from './infrastructure/vendure/saleable-stock';
export { codOrderScopeOf } from './domain/cod-order-reach';
export { listCallerOf } from './api/list-caller';
// A merchant's order (D4110): the duplicate reads its source order and places through the intake transaction.
export { type DashboardPlacedOrder, DashboardOrderPlacer } from './infrastructure/dashboard-order.placer';
export { type CodOrderCopy, type CodOrderCopyLine, CodOrderCopyReader } from './infrastructure/cod-order-copy.reader';
export type { DashboardOrder, DashboardOrderLine } from './domain/dashboard-order';
export { type DashboardOrderRefusal, DashboardOrderRefusedError } from './domain/errors';
export type { SpamGate } from './domain/spam-gate';
export { SpamGateRegistry } from './infrastructure/spam-gate.registry';
export { HoldReview } from './application/hold-review';
export { type OrderSample, type OrderSampleQuery, OrderSamples } from './infrastructure/order-samples.repository';
