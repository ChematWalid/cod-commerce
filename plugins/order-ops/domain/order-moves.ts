import { COD_ORDER_STATES, type CodOrderState, type OrderActorKind, type OutboxTopic } from '@cod/shared';
import type { FulfilmentOrigin } from './ports/fulfilment-places.port';

/**
 * Who moves an order and what the move carries beyond its states (D4100): set by an order-ops use case around the
 * Vendure transition, read by the process hook. A transition nobody set one for (a Vendure-native call, a fulfilment)
 * is the platform's: {@link SYSTEM_ACTION}.
 */
export interface OrderOpsAction {
  readonly actorKind: OrderActorKind;
  /** The Vendure administrator who acted; null or absent for the platform or a carrier. */
  readonly actorId?: number | null;
  /** The cancel a `→ Cancelled` move records; absent records "no reason given" from `actorKind`. */
  readonly cancel?: {
    readonly reasonId: string | null;
    readonly note: string | null;
    readonly source: OrderActorKind;
    /** The signals' reason group (`none` when no reason), set by the staff cancel that knows the reason's name. */
    readonly reasonGroup?: string;
  };
  readonly reopensEnded?: true;
  readonly origin?: FulfilmentOrigin;
  /** The callback time a `→ Scheduled` move records; absent records none. */
  readonly scheduledAt?: Date | null;
}

/** The action of a move no use case announced. */
export const SYSTEM_ACTION: OrderOpsAction = { actorKind: 'system' };

/** What a move does to the order's stock: release its allocations, allocate them again, or nothing. */
export type StockEffect = 'release' | 'allocate' | 'none';

/** The states of a placed order whose stock is still allocated, not yet handed to a carrier (ADR 0009 §1). */
const ALLOCATED_STATES: readonly CodOrderState[] = ['Pending', 'Scheduled', 'Confirmed'];

/** True for a state of the `cod_order` read model; Vendure's cart and payment states are not. */
export const isCodOrderState = (state: string): state is CodOrderState =>
  (COD_ORDER_STATES as readonly string[]).includes(state);

/** Cancelling a placed, not shipped order releases its stock; the restore (`Cancelled → Pending`) takes it again. */
export function stockEffectOf(from: CodOrderState, to: CodOrderState): StockEffect {
  if (to === 'Cancelled' && ALLOCATED_STATES.includes(from)) return 'release';
  if (from === 'Cancelled' && to === 'Pending') return 'allocate';
  return 'none';
}

/**
 * The outbox topics of one move (D4104): always `order.status_changed`, plus the topic of the move's kind:
 * `order.confirmed` on the first confirm only, `order.canceled`, `order.scheduled`, and `order.restored` for
 * `Cancelled → Pending`.
 */
export function statusTopicsOf(from: CodOrderState, to: CodOrderState, firstConfirm: boolean): OutboxTopic[] {
  const topics: OutboxTopic[] = ['order.status_changed'];
  if (to === 'Confirmed' && firstConfirm) topics.push('order.confirmed');
  if (to === 'Cancelled') topics.push('order.canceled');
  if (to === 'Delivered') topics.push('order.delivered');
  if (to === 'Returned') topics.push('order.returned');
  if (to === 'Scheduled') topics.push('order.scheduled');
  if (from === 'Cancelled' && to === 'Pending') topics.push('order.restored');
  return topics;
}
