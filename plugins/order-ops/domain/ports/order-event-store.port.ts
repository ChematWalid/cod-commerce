import type { CodOrderState, OrderActorKind, TenantScope } from '@cod/shared';
import type { ORDER_EVENT_KINDS } from '../constants';

/** One of the {@link ORDER_EVENT_KINDS}. */
export type OrderEventKind = (typeof ORDER_EVENT_KINDS)[number];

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
  /** The Vendure administrator who acted; null for the platform or a carrier. */
  readonly actorId: number | null;
  readonly actorKind: OrderActorKind;
  /** Flat facts of the event (a cancel reason, a comment id); null when none. */
  readonly payload: Readonly<Record<string, string | number | boolean | null>> | null;
  readonly occurredAt: Date;
}

/** A row to append. */
export type NewOrderEvent = Omit<OrderEventRow, 'id'>;

/** The business's order timeline; every call reads and writes only `scope.businessId`'s rows. */
export interface OrderEventStore {
  /** Appends one row; the table is append-only for the application. */
  append(scope: TenantScope, event: NewOrderEvent): Promise<void>;
  /** The order's latest `limit` rows in `storeIds` (the caller's reachable stores), oldest first. */
  listOf(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    limit: number,
  ): Promise<readonly OrderEventRow[]>;
}
