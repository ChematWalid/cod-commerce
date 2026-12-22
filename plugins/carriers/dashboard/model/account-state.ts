import type { CarrierAccountDetails, CarrierPriceProblem } from '@cod/shared';

/** What the status of an account says; a refused sign-in outweighs one that was never checked. */
export type AccountState = 'auth-failed' | 'unchecked' | 'active';

export function accountStateOf({
  status,
  credentialsUnchecked,
}: Pick<CarrierAccountDetails, 'status' | 'credentialsUnchecked'>): AccountState {
  if (status === 'auth_failed') return 'auth-failed';
  return credentialsUnchecked === true ? 'unchecked' : 'active';
}

/** What the price line of an account says: the reason nothing was written, or how far the sync is. */
export type PriceSyncState = CarrierPriceProblem | 'pending' | 'synced' | 'never';

/** Null for a carrier that gives no prices: it has no price line and no sync action. */
export function priceSyncStateOf({ priceSync }: Pick<CarrierAccountDetails, 'priceSync'>): PriceSyncState | null {
  if (priceSync === undefined) return null;
  if (priceSync.problem !== null) return priceSync.problem;
  if (priceSync.pending) return 'pending';
  return priceSync.syncedAt === null ? 'never' : 'synced';
}
