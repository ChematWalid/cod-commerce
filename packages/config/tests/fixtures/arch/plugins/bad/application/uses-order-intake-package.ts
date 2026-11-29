import { orderIntakeEntry } from '@cod/plugin-order-intake';

/** Forbidden: application/ declares ports, it never imports the order-intake entry (P3.S4). */
export const orderIntakeInApplication = orderIntakeEntry;
