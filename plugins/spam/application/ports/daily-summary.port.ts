import type { StoreId, TenantScope } from '@cod/shared';
import type { SummaryState } from '../../domain/summary-schedule';

/** An active store with the scope of its business. */
export interface SummaryStore {
  readonly scope: TenantScope;
  readonly storeId: StoreId;
}

/** Every active store of the platform, page by page, as the jobs walk them. */
export interface SummaryStoreDirectory {
  /** Up to `limit` active stores with an id above `afterId` (all when absent), ascending. */
  activeStoresAfter(afterId: StoreId | undefined, limit: number): Promise<readonly SummaryStore[]>;
}

/** The daily summary's state and its one write. */
export interface DailySummaryLedger {
  /** The store's settings (defaults when it saved none) and the local day its summary last went. */
  stateOf(scope: TenantScope, storeId: StoreId): Promise<SummaryState>;
  /**
   * Marks `day` as sent and adds the `spam.daily-summary` event, in one transaction. False, with nothing written,
   * when a concurrent run marked that day first.
   */
  send(scope: TenantScope, storeId: StoreId, day: string, heldCount: number): Promise<boolean>;
}
