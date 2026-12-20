import type { TenantScope } from '@cod/shared';

/** The business activity log of a manual assignee change (D4416): an order row on the order's store, no names. */
export interface AssigneeActivityLog {
  /** Records the change of `codOrderId`'s assignee, in the caller's transaction. */
  record(scope: TenantScope, order: { readonly codOrderId: string; readonly storeId: string }): Promise<void>;
}
