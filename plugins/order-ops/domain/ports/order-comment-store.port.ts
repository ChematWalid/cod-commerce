import type { TenantScope } from '@cod/shared';

/** A staff comment on an order; `authorId` is the Vendure administrator. */
export interface OrderCommentRow {
  readonly id: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly authorId: number;
  readonly body: string;
  readonly createdAt: Date;
}

/** A comment to add. */
export type NewOrderComment = Omit<OrderCommentRow, 'id'>;

/** One comment `id` of the order `codOrderId`. */
export type OrderCommentKey = Pick<OrderCommentRow, 'codOrderId' | 'id'>;

/** The Vendure administrator behind the request: the author of a comment or an edit row. */
export interface ActingAdministratorPort {
  /** @throws Error for a request with no administrator: comment and order-action routes are staff only. */
  idOf(scope: TenantScope): Promise<number>;
}

/**
 * The business's order comments; every call reads and writes only `scope.businessId`'s rows, and a call that takes
 * `storeIds` (the caller's reachable stores, from `tenantOf(ctx).storeIds` or its per-store permission set) only the
 * rows of those stores.
 */
export interface OrderCommentStore {
  /** The order's comments that are not deleted, oldest first; none outside `storeIds`. */
  list(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<readonly OrderCommentRow[]>;
  /** How many comments the order has ever had in `storeIds`, deleted ones counted. */
  countOf(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<number>;
  /** Adds a comment and returns its id. */
  insert(scope: TenantScope, comment: NewOrderComment): Promise<string>;
  /** Marks the comment `key` names deleted at `at`; false when there is no such live comment in `storeIds`. */
  softDelete(scope: TenantScope, storeIds: readonly string[], key: OrderCommentKey, at: Date): Promise<boolean>;
}
