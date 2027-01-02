import type { CodOrderState, OrderActorKind, TenantScope } from '@cod/shared';
import type { ORDER_EVENT_KINDS } from '../constants';

/** One of the {@link ORDER_EVENT_KINDS}. */
export type OrderEventKind = (typeof ORDER_EVENT_KINDS)[number];

/** Facts of an event (a cancel reason, a comment id, an edit's changed field names); never buyer details. */
export type OrderEventPayload = Readonly<
  Record<
    string,
    string | number | boolean | null | readonly string[] | readonly Readonly<Record<string, string | boolean>>[]
  >
>;

/** One timeline row (D4103): the single source of an order's timeline and status history. */
export interface OrderEventRow {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly kind: OrderEventKind;
  /** The state left; null on rows that change no state. */
  readonly from: CodOrderState | null;
  /** The state entered; null on rows that change no state. */
  readonly to: CodOrderState | null;
  /** The Vendure administrator who acted; null for the platform, a carrier or an unresolved session. */
  readonly actorId: number | null;
  readonly actorKind: OrderActorKind;
  /** Null when the event has no facts. */
  readonly payload: OrderEventPayload | null;
  readonly occurredAt: Date;
}

/** A row to append. */
export type NewOrderEvent = Omit<OrderEventRow, 'id'>;

/** The business's order timeline; every call reads and writes only `scope.businessId`'s rows. */
export interface OrderEventStore {
  /** Appends one row; the table is append-only for the application. */
  append(scope: TenantScope, event: NewOrderEvent): Promise<void>;
  /** The order's latest `limit` rows in `storeIds` (the caller's reachable stores), of `kind` when given, oldest first. */
  listOf(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    query: OrderEventQuery,
  ): Promise<readonly OrderEventRow[]>;
}

/** How many of an order's latest rows to read, and of which kind (every kind when absent). */
export interface OrderEventQuery {
  readonly limit: number;
  readonly kind?: OrderEventKind;
}

/** A timeline row written outside a status move: an edit of the order, an assignment (P4.S4), a return or an exchange (P5.S3). */
export interface OrderTimelineEntry {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly kind: Exclude<OrderEventKind, 'status' | 'comment'>;
  /** Order states only (the timeline shows them as API statuses); omit for a row that moves nothing. */
  readonly from?: CodOrderState | null;
  readonly to?: CodOrderState | null;
  readonly actorKind: OrderActorKind;
  /** The acting Vendure administrator's id; omit for the platform. */
  readonly actorId?: number | null;
  /** Ids, field names and times only (an assignment's `fromAssigneeId`/`toAssigneeId`), never buyer details. */
  readonly payload: OrderEventPayload | null;
}

/**
 * Appends a non-move row to an order's timeline, in the caller's transaction, at the current time. The caller has
 * already authorized the change and read the order within its reach: the writer checks neither, only the business.
 */
export interface OrderTimelineWriter {
  append(scope: TenantScope, entry: OrderTimelineEntry): Promise<void>;
}

/** Whether an order was merged into another (D4810): its timeline holds the `mergedInto` link row of the merge. */
export interface MergedOrderLookup {
  isMergedAway(scope: TenantScope, codOrderId: string): Promise<boolean>;
}
