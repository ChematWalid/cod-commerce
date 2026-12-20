import { orderOpsEntry } from '@cod/plugin-order-ops';

/** Forbidden: api/ goes through its own application ports, never the order-ops entry (D4705). */
export const orderOpsInApi = orderOpsEntry;
