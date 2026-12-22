import type { DispatchAgentView, DispatchFailure, TenantScope } from '@cod/shared';
import type { CarrierAccountRecord } from './account-store.port';

/** The accounts a dispatch request points at. */
export interface DispatchAccounts {
  /**
   * The live accounts among `ids`, held `FOR SHARE` in ascending id order until the scope's transaction ends, so a
   * delete waits and then finds the parcels (M13). The orders' rows are locked before.
   */
  shareAll(scope: TenantScope, ids: readonly string[]): Promise<readonly CarrierAccountRecord[]>;
  /** Oldest first. */
  list(scope: TenantScope): Promise<readonly CarrierAccountRecord[]>;
  /** What to call the account `id`, also once it is deleted. */
  named(scope: TenantScope, id: string): Promise<DispatchAgentView | null>;
}

/** One dispatch request as stored (D5109). */
export interface DispatchBatchRecord {
  readonly id: string;
  /** The account the request named; null when each order goes with its own. */
  readonly carrierAccountId: string | null;
  /** The administrator who asked; null for one without a member account. */
  readonly requestedById: string | null;
  readonly preflightFailures: readonly DispatchFailure[];
  readonly parcelIds: readonly string[];
}

/** The business's dispatch requests. */
export interface DispatchBatches {
  newId(): string;
  insert(scope: TenantScope, batch: DispatchBatchRecord): Promise<void>;
  find(scope: TenantScope, id: string): Promise<DispatchBatchRecord | null>;
}

/** The business activity log, written in the scope's transaction. */
export interface DispatchActivity {
  /** The signed-in member sent these orders to a carrier (D5111). */
  dispatchAsked(
    scope: TenantScope,
    orders: readonly { readonly id: string; readonly storeId: string }[],
  ): Promise<void>;
}
