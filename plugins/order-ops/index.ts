// The public entry of order-ops: only the server registers the plugin and checks its partitioned schema (P4.S1).
export { OrderOpsPlugin } from './order-ops.plugin';
export { orderOpsProcess } from './infrastructure/vendure/order-ops-process';
export { ORDER_EVENT_SCHEMA } from './infrastructure/order-event-schema';
