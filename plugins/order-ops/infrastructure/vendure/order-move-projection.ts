import type { CodOrderProjection } from '@cod/plugin-order-intake';
import type { CodOrderState } from '@cod/shared';
import type { NewOrderEvent } from '../../domain/ports/order-event-store.port';
import type { MoveSignal } from '../../domain/ports/order-signals.port';
import { CANCEL_GROUP_NONE } from '../../domain/signals/constants';
import type { OrderOpsAction } from '../../domain/order-moves';

/** One Vendure transition of a placed order, with the action that asked for it. */
export interface OrderMove {
  /** The Vendure order id. */
  readonly orderId: string;
  readonly from: CodOrderState;
  readonly to: CodOrderState;
  readonly at: Date;
  readonly action: OrderOpsAction;
}

/** The cancel a `→ Cancelled` move records: the action's, else "no reason given" by whoever acted. */
const cancelOf = ({ action }: OrderMove): NonNullable<CodOrderProjection['cancel']> =>
  action.cancel ?? { reasonId: null, note: null, source: action.actorKind };

/**
 * What `move` writes on `cod_order`: the status; the cancel on entering `Cancelled`, cleared on the restore; the
 * callback time on entering `Scheduled`, cleared on leaving it; the confirm time on entering `Confirmed` (kept on the
 * first one only) and the spam mark off, since a confirmed order is a real one; the custom status always cleared, since a label set in one state is stale in the next (D4126).
 */
export function projectionOf(move: OrderMove): CodOrderProjection {
  const { orderId, from, to, at, action } = move;
  return {
    orderId,
    to,
    at,
    customStatusId: null,
    ...(to === 'Cancelled' ? { cancel: cancelOf(move) } : {}),
    ...(from === 'Cancelled' ? { cancel: null } : {}),
    ...(to === 'Scheduled' ? { scheduledAt: action.scheduledAt ?? null } : {}),
    ...(from === 'Scheduled' ? { scheduledAt: null } : {}),
    ...(to === 'Confirmed' ? { confirmedAt: at, isSpam: false } : {}),
  };
}

/**
 * The flat facts the move's timeline row keeps: the cancel, or the callback time; null for a plain move. The cancel's
 * free-text note is staff-written and may hold buyer details: it stays here, tenant-scoped, out of the outbox and logs,
 * so the note length cap and buyer erasure must cover `order_event.payload` as well as `cod_order.cancelNote`.
 */
function eventPayloadOf(move: OrderMove): NewOrderEvent['payload'] {
  if (move.to === 'Cancelled') {
    const { reasonId, note, source } = cancelOf(move);
    return { cancelReasonId: reasonId, cancelNote: note, cancelSource: source };
  }
  if (move.to === 'Scheduled') return { scheduledAt: move.action.scheduledAt?.toISOString() ?? null };
  return null;
}

/** The `order_event` row of `move` on the order's `cod_order` row (D4103). */
export const statusEventOf = (move: OrderMove, codOrderId: string, storeId: string): NewOrderEvent => ({
  storeId,
  codOrderId,
  kind: 'status',
  from: move.from,
  to: move.to,
  actorId: move.action.actorId ?? null,
  actorKind: move.action.actorKind,
  payload: eventPayloadOf(move),
  occurredAt: move.at,
});

/** What the move's counters label: the states, who moved it, and for a cancel its reason group and source. */
export const signalOf = (move: OrderMove, firstConfirm: boolean): MoveSignal => ({
  from: move.from,
  to: move.to,
  actorKind: move.action.actorKind,
  firstConfirm,
  cancelGroup: move.action.cancel?.reasonGroup ?? CANCEL_GROUP_NONE,
  cancelSource: cancelOf(move).source,
});
