// The public entry of order-ops: only the server registers the plugin and checks its partitioned schema (P4.S1);
// another plugin's module injects `PRE_CONFIRM_CHECKS` to register a pre-confirm check (D4105, the P6.S1 stock check)
// and `ORDER_TIMELINE_WRITER` to append an order's assignment or edit rows (P4.S4); customers injects `ORDER_CANCELLER`
// to cancel a blocked buyer's unshipped orders (D4705).
export { OrderOpsPlugin } from './order-ops.plugin';
export { orderOpsProcess } from './infrastructure/vendure/order-ops-process';
export { ORDER_EVENT_SCHEMA } from './infrastructure/order-event-schema';
export {
  type OrderPreConfirmCheck,
  PRE_CONFIRM_CHECKS,
  type PreConfirmCheckRegistrar,
} from './infrastructure/pre-confirm-checks';
export { ORDER_TIMELINE_WRITER } from './application/order-timeline-writer';
export { ORDER_CANCELLER, type OrderCanceller } from './application/order-canceller';
export type { OrderTimelineEntry, OrderTimelineWriter } from './domain/ports/order-event-store.port';
export type { PreConfirmResult } from './domain/pre-confirm';
export type { ActionOrder as PreConfirmOrder } from './domain/ports/order-actions.port';
