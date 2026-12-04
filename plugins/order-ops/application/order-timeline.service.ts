import { apiStatusOf, type OrderActorKind, type OrderStatus } from '@cod/shared';
import { ORDER_TIMELINE_MAX_EVENTS } from '../domain/constants';
import type { ActionOrderReader } from '../domain/ports/order-actions.port';
import type { OrderEventKind, OrderEventRow, OrderEventStore } from '../domain/ports/order-event-store.port';
import { type StatusChange, type StatusStage, statusHistoryOf } from '../domain/status-history';
import { type ActionCaller, callerOrderOf } from './action-caller';

/** What the timeline reads through. */
export interface OrderTimelinePorts {
  readonly orders: ActionOrderReader;
  readonly events: OrderEventStore;
}

/**
 * One timeline row as staff see it: API statuses (D4101), the acting administrator's id, and of the row's facts only
 * ids, times and field names (a cancel note or a comment's text may hold buyer details, so neither is shown).
 */
export interface OrderTimelineEvent {
  readonly at: Date;
  readonly kind: OrderEventKind;
  readonly from: OrderStatus | null;
  readonly to: OrderStatus | null;
  readonly actorKind: OrderActorKind;
  readonly actorId: string | null;
  readonly commentId: string | null;
  /** A cancel's reason id; null when none was given or the row is no cancel. */
  readonly cancelReasonId: string | null;
  /** A schedule's or reschedule's callback time. */
  readonly scheduledAt: Date | null;
  /** The fields an edit changed; empty on other rows. */
  readonly changedFields: readonly string[];
}

/** An order's `statusHistory` and its timeline rows, oldest first. */
export interface OrderTimeline {
  readonly statusHistory: readonly StatusStage[];
  readonly events: readonly OrderTimelineEvent[];
}

const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const eventOf = ({ occurredAt, kind, from, to, actorKind, actorId, payload }: OrderEventRow): OrderTimelineEvent => {
  const scheduledAt = textOf(payload?.['scheduledAt']);
  const changedFields = payload?.['changedFields'];
  return {
    at: occurredAt,
    kind,
    from: from === null ? null : apiStatusOf(from),
    to: to === null ? null : apiStatusOf(to),
    actorKind,
    actorId: actorId === null ? null : String(actorId),
    commentId: textOf(payload?.['commentId']),
    cancelReasonId: textOf(payload?.['cancelReasonId']),
    scheduledAt: scheduledAt === null ? null : new Date(scheduledAt),
    changedFields: Array.isArray(changedFields) ? changedFields : [],
  };
};

/**
 * An order's timeline from its latest `order_event` rows and its creation (D4103, D4107, D4121), within the caller's
 * stores. The status history reads the `status` rows on their own, so comments never crowd them out of the cap.
 */
export class OrderTimelineService {
  constructor(private readonly ports: OrderTimelinePorts) {}

  /** @throws {OrderNotFoundError} for another business's or store's or an unknown order. */
  async timeline(caller: ActionCaller, id: string, now = new Date()): Promise<OrderTimeline> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const read = (kind?: OrderEventKind) =>
      this.ports.events.listOf(caller.scope, [order.storeId], order.id, { limit: ORDER_TIMELINE_MAX_EVENTS, kind });
    const [rows, statusRows] = await Promise.all([read(), read('status')]);
    const changes = statusRows.flatMap((row): StatusChange[] =>
      row.to === null ? [] : [{ at: row.occurredAt, to: row.to }],
    );
    return { statusHistory: statusHistoryOf(order.createdAt, changes, now), events: rows.map(eventOf) };
  }
}
