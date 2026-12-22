import type { CustomStatusKind, TenantScope } from '@cod/shared';

/** The business's custom statuses, as far as labelling asks. */
export interface LabelLookup {
  find(scope: TenantScope, id: string): Promise<{ readonly kind: CustomStatusKind; readonly isActive: boolean } | null>;
}

export interface LabelledOrders {
  /** False, writing nothing, when one of the orders is not dispatched. Needs the caller's transaction. */
  label(scope: TenantScope, codOrderIds: readonly string[], statusId: string | null): Promise<boolean>;
}
