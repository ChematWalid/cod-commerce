import { orderIntakeEntry } from '@cod/plugin-order-intake';

/** Forbidden: order-ops use cases reach the `cod_order` read model through their own ports, never the intake entry (D4100). */
export const orderIntakeInOrderOpsApplication = orderIntakeEntry;
