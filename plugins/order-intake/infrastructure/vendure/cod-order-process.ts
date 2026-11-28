import type { OrderProcess, OrderState } from '@vendure/core';

declare module '@vendure/core/dist/service/helpers/order-state-machine/order-state' {
  interface CustomOrderStates {
    /** Placed by the intake, awaiting confirmation (ADR 0009). */
    Pending: never;
    Confirmed: never;
    Scheduled: never;
    /** Reached in P4.S2, which completes the transition table. */
    Returned: never;
  }
}

/**
 * The minimal COD order process (D3406): an authorized COD payment makes the order `Pending`, and a pending order can
 * be confirmed, scheduled or cancelled. Only what P3 needs; P4.S2 completes the table (and adds `Returned`'s way in,
 * so it has no transitions yet and Vendure does not warn about an unreachable state).
 */
export const codOrderProcess: OrderProcess<'Pending' | 'Confirmed' | 'Scheduled'> = {
  transitions: {
    PaymentAuthorized: { to: ['Pending'], mergeStrategy: 'merge' },
    Pending: { to: ['Confirmed', 'Scheduled', 'Cancelled'] },
    Confirmed: { to: [] },
    Scheduled: { to: [] },
  },
};

/** The order states the COD process adds, for code that names one. */
export const COD_PENDING_STATE: OrderState = 'Pending';
