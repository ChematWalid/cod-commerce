import type { CodOrderState } from './status-map';

/**
 * The legal moves between `cod_order` states (ADR 0009 §1): the COD transitions plus the Vendure defaults COD keeps.
 * A shipped order is never cancelled (carrier problems go to `Returned`); `Cancelled → Pending` is the restore;
 * `Delivered` and `Returned` are final.
 */
export const ORDER_TRANSITIONS: Readonly<Record<CodOrderState, readonly CodOrderState[]>> = {
  Pending: ['Scheduled', 'Confirmed', 'Cancelled'],
  Scheduled: ['Pending', 'Confirmed', 'Cancelled'],
  Confirmed: ['Pending', 'Cancelled', 'PartiallyShipped', 'Shipped'],
  Cancelled: ['Pending'],
  PartiallyShipped: ['Shipped', 'PartiallyDelivered', 'Delivered'],
  Shipped: ['PartiallyDelivered', 'Delivered', 'Returned'],
  PartiallyDelivered: ['Delivered'],
  Delivered: [],
  Returned: [],
};

/** True when an order may move from `from` to `to`; staying in the same state is not a transition. */
export const isLegalTransition = (from: CodOrderState, to: CodOrderState): boolean =>
  ORDER_TRANSITIONS[from].includes(to);
