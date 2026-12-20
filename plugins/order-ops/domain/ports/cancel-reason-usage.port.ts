import type { TenantScope } from '@cod/shared';

/** How many orders record each cancel reason, read from the order read model (D4100, M2). */
export interface CancelReasonUsagePort {
  /** Orders of `storeIds` per reason id; a reason no order of them records is absent. */
  countByReason(scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
}
