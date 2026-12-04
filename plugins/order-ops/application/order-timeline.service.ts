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
 * One timeline row as staff see it: API statuses (D4101), the acting administrator's id, and of the row's facts only a
 * comment's id (a cancel note may hold buyer details).
 */
export interface OrderTimelineEvent {
  readonly at: Date;
  readonly kind: OrderEventKind;
  readonly from: OrderStatus | null;
  readonly to: OrderStatus | null;
  readonly actorKind: OrderActorKind;
  readonly actorId: string | null;
  readonly commentId: string | null;
}

/** An order's `statusHistory` and its timeline rows, oldest first. */
export interface OrderTimeline {
  readonly statusHistory: readonly StatusStage[];
  readonly events: readonly OrderTimelineEvent[];
}

const eventOf = ({ occurredAt, kind, from, to, actorKind, actorId, payload }: OrderEventRow): OrderTimelineEvent => {
  const commentId = payload?.['commentId'];
  return {
    at: occurredAt,
    kind,
    from: from === null ? null : apiStatusOf(from),
    to: to === null ? null : apiStatusOf(to),
    actorKind,
    actorId: actorId === null ? null : String(actorId),
    commentId: typeof commentId === 'string' ? commentId : null,
  };
};

/**
 * An order's timeline from its latest `order_event` rows and its creation (D4103, D4107, D4121), within the caller's
 * stores.
 */
export class OrderTimelineService {
  constructor(private readonly ports: OrderTimelinePorts) {}

  /** @throws {OrderNotFoundError} for another business's or store's or an unknown order. */
  async timeline(caller: ActionCaller, id: string, now = new Date()): Promise<OrderTimeline> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const rows = await this.ports.events.listOf(caller.scope, [order.storeId], order.id, ORDER_TIMELINE_MAX_EVENTS);
    const changes = rows.flatMap((row): StatusChange[] =>
      row.kind === 'status' && row.to !== null ? [{ at: row.occurredAt, to: row.to }] : [],
    );
    return { statusHistory: statusHistoryOf(order.createdAt, changes, now), events: rows.map(eventOf) };
  }
}
