import { orderOpsEntry } from '@cod/plugin-order-ops';

/** Forbidden: application/ declares ports, never the order-ops entry (P4.S4). */
export const order_opsInApplication = orderOpsEntry;
