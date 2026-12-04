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

/** The business's order comments; every call reads and writes only `scope.businessId`'s rows. */
export interface OrderCommentStore {
  /** The order's comments that are not deleted, oldest first. */
  list(scope: TenantScope, codOrderId: string): Promise<readonly OrderCommentRow[]>;
  /** Adds a comment and returns its id. */
  insert(scope: TenantScope, comment: NewOrderComment): Promise<string>;
  /** Marks the order's comment `id` deleted at `at`; false when there is no such live comment. */
  softDelete(scope: TenantScope, codOrderId: string, id: string, at: Date): Promise<boolean>;
}
