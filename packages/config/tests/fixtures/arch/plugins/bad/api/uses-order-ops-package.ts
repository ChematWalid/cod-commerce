import { orderOpsEntry } from '@cod/plugin-order-ops';

/** Forbidden: api/ goes through its own application ports, never the order-ops entry (P4.S4). */
export const order_opsInApi = orderOpsEntry;
