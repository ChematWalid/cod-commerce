// The public entry of order-ops: only the server registers the plugin (P4.S1).
export { OrderOpsPlugin } from './order-ops.plugin';
export { orderOpsProcess } from './infrastructure/vendure/order-ops-process';
