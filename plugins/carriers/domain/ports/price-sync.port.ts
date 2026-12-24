import type { BusinessId, TenantScope } from '@cod/shared';
import type { PriceSyncOutcome } from '../price-sync';

/** The accounts of every business whose prices are due, the longest due first. */
export interface DuePriceSyncs {
  pricesDue(
    now: Date,
    limit: number,
  ): Promise<readonly { readonly accountId: string; readonly businessId: BusinessId }[]>;
}

/** The scope of a business for work no request asked for. */
export interface WorkerScopes {
  of(businessId: BusinessId): Promise<TenantScope>;
}

/** Writes what an account's carrier bills into the business's fee groups that name it. */
export interface AccountPrices {
  /**
   * `unused`: no group names the account, and the carrier was not asked. `skipped`: the carrier gave no prices.
   *
   * @throws the typed `Carrier*Error` of a call that failed, or a domain error for prices that cannot be written.
   */
  syncAccount(scope: TenantScope, accountId: string): Promise<'synced' | 'unused' | 'skipped'>;
}

/** Where the price syncs report; none may throw. */
export interface PriceSyncSignals {
  ended(sync: {
    readonly businessId: string;
    readonly accountId: string;
    readonly system: string;
    readonly result: PriceSyncOutcome['result'];
  }): void;
  /** A fault of our own; `error` is its class name. The account is looked at again once its claim is over. */
  faulted(sync: { readonly businessId: string; readonly accountId: string; readonly error: string }): void;
}
