import { orderOpsEntry } from '@cod/plugin-order-ops';

/** Forbidden: application/ declares ports, it never imports the order-ops entry (D4705). */
export const orderOpsInApplication = orderOpsEntry;
