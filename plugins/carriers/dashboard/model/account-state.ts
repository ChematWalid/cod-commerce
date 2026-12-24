import type { CarrierAccountDetails, CarrierPriceProblem } from '@cod/shared';

/** What the status of an account says; a refused sign-in outweighs one that was never checked. */
export type AccountState = 'auth-failed' | 'connect-only' | 'unchecked' | 'active';

export function accountStateOf({
  status,
  credentialsUnchecked,
  connectOnly,
}: Pick<CarrierAccountDetails, 'status' | 'credentialsUnchecked' | 'connectOnly'>): AccountState {
  if (status === 'auth_failed') return 'auth-failed';
  if (connectOnly === true) return 'connect-only';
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

/**
 * What a save is told with: its message, or that message's twin: `-connect-only` when no parcel can be sent with the
 * account yet, `-unchecked` when the sign-in could not be checked.
 */
export const savedMessageOf =
  (id: string, values?: Readonly<Record<string, string>>) =>
  (answer: unknown): { readonly id: string; readonly values?: Readonly<Record<string, string>> } => {
    const account = answer as Partial<CarrierAccountDetails> | undefined;
    const unchecked = account?.credentialsUnchecked === true ? '-unchecked' : '';
    const twin = account?.connectOnly === true ? '-connect-only' : unchecked;
    return { id: `${id}${twin}`, ...(values === undefined ? {} : { values }) };
  };
