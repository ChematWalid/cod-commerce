import { orderIntakeEntry } from '@cod/plugin-order-intake';

/** Forbidden: api/ goes through its own application ports, never the order-intake entry (P3.S4). */
export const orderIntakeInApi = orderIntakeEntry;
