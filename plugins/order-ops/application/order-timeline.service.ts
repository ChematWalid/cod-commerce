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
 * ids, times, field names and the note of a parcel dealt with by hand (a cancel note or a comment's text may hold buyer details, so neither is shown).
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
  /** An order edit's numbers (D4309); null on other rows and on a status, spam or callback edit. */
  readonly diff: OrderEditDiff | null;
  /** The other order of a merge (D4805): the merged one on the kept order's link row, the kept one on the other's. */
  readonly mergedWith: string | null;
  /** The other order of an exchange (P5.S3): the new one on the first order's row, the first one on the new order's. */
  readonly exchangeWith: string | null;
  /** What an exchange's row warns of, such as a return that could not reopen (R19); null on a plain link. */
  readonly exchangeCode: string | null;
  /** What a return's row says happened to it (`open`, `processed`, `void`, `reversed`, `paid-first`, `refused-first`); null on every other row. */
  readonly returnState: string | null;
  readonly note: string | null;
  readonly atLastCount: readonly GoodsAtCount[];
}

export interface GoodsAtCount {
  readonly name: string;
  readonly wasBack: boolean;
}

/** What an order edit recorded, whole DZD: never a buyer value (D4309). */
export interface OrderEditDiff {
  readonly totalBefore: number;
  readonly totalAfter: number;
  readonly shippingBefore: number;
  readonly shippingAfter: number;
  readonly shippingSource: string;
  readonly manualDiscount: number;
  /** `"<variantId>:<before>:<after>"` per variant whose units changed. */
  readonly qtyChanges: readonly string[];
  readonly contentsChanged: readonly string[];
}

/** An order's `statusHistory` and its timeline rows, oldest first. */
export interface OrderTimeline {
  readonly statusHistory: readonly StatusStage[];
  readonly events: readonly OrderTimelineEvent[];
}

const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const numberOf = (value: unknown): number => (typeof value === 'number' ? value : 0);

/** The numbers of an order edit's row; any other row, or an edit row without `totalBefore`, has none. */
function editDiffOf({ kind, payload }: OrderEventRow): OrderEditDiff | null {
  if (kind !== 'edit' || typeof payload?.['totalBefore'] !== 'number') return null;
  const { qtyChanges, contentsChanged } = payload;
  return {
    totalBefore: payload['totalBefore'],
    totalAfter: numberOf(payload['totalAfter']),
    shippingBefore: numberOf(payload['shippingBefore']),
    shippingAfter: numberOf(payload['shippingAfter']),
    shippingSource: textOf(payload['shippingSource']) ?? '',
    manualDiscount: numberOf(payload['manualDiscount']),
    qtyChanges: Array.isArray(qtyChanges) ? qtyChanges : [],
    contentsChanged: Array.isArray(contentsChanged) ? contentsChanged : [],
  };
}

/** The other order a merge's link row names (D4805); null on any other row. */
const mergedWithOf = ({ payload }: OrderEventRow): string | null =>
  textOf(payload?.['mergedFrom']) ?? textOf(payload?.['mergedInto']);

/** What the row of an exchange or of a return says; nothing on any other row. */
const returnsFactsOf = ({ kind, payload }: OrderEventRow) => ({
  exchangeWith: kind === 'exchange' ? textOf(payload?.['linkedOrderId']) : null,
  exchangeCode: kind === 'exchange' ? textOf(payload?.['code']) : null,
  returnState: kind === 'return' ? textOf(payload?.['returnState']) : null,
});

const isGoodsAtCount = (value: unknown): value is GoodsAtCount =>
  typeof value === 'object' && value !== null && 'name' in value && 'wasBack' in value;

function byHandFactsOf({ payload }: OrderEventRow): Pick<OrderTimelineEvent, 'note' | 'atLastCount'> {
  const counted = payload?.['atLastCount'];
  return {
    note: textOf(payload?.['byHandNote']),
    atLastCount: Array.isArray(counted) ? counted.filter(isGoodsAtCount) : [],
  };
}

const eventOf = (row: OrderEventRow): OrderTimelineEvent => {
  const { occurredAt, kind, from, to, actorKind, actorId, payload } = row;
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
    diff: editDiffOf(row),
    mergedWith: mergedWithOf(row),
    ...byHandFactsOf(row),
    ...returnsFactsOf(row),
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
