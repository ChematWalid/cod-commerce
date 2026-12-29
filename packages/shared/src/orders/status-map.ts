import type { OrderStatus } from '../statuses/order-statuses';

/**
 * The states a `cod_order` row (and its Vendure order) can hold, capitalised as Vendure names them (ADR 0009, D4101).
 * The API and dashboard never show these; they speak {@link OrderStatus} through {@link apiStatusOf}.
 */
export const COD_ORDER_STATES = [
  'Pending',
  'Confirmed',
  'Scheduled',
  'Cancelled',
  'PartiallyShipped',
  'Shipped',
  'PartiallyDelivered',
  'Delivered',
  'Returned',
] as const;

/** One of the {@link COD_ORDER_STATES}. */
export type CodOrderState = (typeof COD_ORDER_STATES)[number];

/** The states of a finished order, whose assignee stays as it is (user ruling 2026-12-22, issue 618). */
export const FINISHED_ORDER_STATES: readonly CodOrderState[] = ['Delivered', 'Cancelled', 'Returned'];
/** The states of an order that may still hold units to send. */
export const UNFINISHED_ORDER_STATES: readonly CodOrderState[] = COD_ORDER_STATES.filter(
  (state) => !FINISHED_ORDER_STATES.includes(state),
);

/** A partial dispatch or delivery reads as the whole one: the API has no partial status (ADR 0009 §2). */
const API_STATUS_OF: Readonly<Record<CodOrderState, Exclude<OrderStatus, 'abandoned'>>> = {
  Pending: 'pending',
  Confirmed: 'confirmed',
  Scheduled: 'scheduled',
  Cancelled: 'canceled',
  PartiallyShipped: 'dispatched',
  Shipped: 'dispatched',
  PartiallyDelivered: 'delivered',
  Delivered: 'delivered',
  Returned: 'returned',
};

/** `abandoned` is an `AbandonedCheckout`, never an order, so it names no state (ADR 0009 §2). */
const COD_ORDER_STATE_OF: Readonly<Record<OrderStatus, CodOrderState | null>> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  scheduled: 'Scheduled',
  canceled: 'Cancelled',
  abandoned: null,
  dispatched: 'Shipped',
  delivered: 'Delivered',
  returned: 'Returned',
};

/** The API status of a `cod_order` state. */
export const apiStatusOf = (state: CodOrderState): OrderStatus => API_STATUS_OF[state];

/** The `cod_order` state an API status names: the whole state for `dispatched`/`delivered`, `null` for `abandoned`. */
export const codOrderStateOf = (status: OrderStatus): CodOrderState | null => COD_ORDER_STATE_OF[status];
