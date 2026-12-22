import { skipToken } from '@tanstack/react-query';
import { LS_KEY_SELECTED_CHANNEL_TOKEN } from '@vendure/dashboard';
import type { StoreScope } from '../model/types';
import { fetchForStore, retriesStoreSwitch } from './store-fetch';
import { placeholderWithinStore } from './store-placeholder';

export type { StoreScope };

/** The channel token requests are sent with, or null when the browser's storage cannot be read or holds none. */
export function readRequestToken(): string | null {
  try {
    return localStorage.getItem(LS_KEY_SELECTED_CHANNEL_TOKEN);
  } catch (error: unknown) {
    console.error('Could not read the selected channel token', error);
    return null;
  }
}

/**
 * A query of `scope`'s store, keyed by it and waiting while the store is unknown. While a new key loads it shows the
 * previous answer only if that answer is of the same store ({@link placeholderWithinStore}). Only a dropped answer of
 * a switched store is retried ({@link retriesStoreSwitch}).
 */
export function storeQuery<T>(
  prefix: readonly string[],
  scope: StoreScope | null,
  fetchAnswer: () => Promise<T>,
  extra = {},
) {
  return {
    queryKey: [...prefix, scope?.storeId ?? null, extra],
    queryFn: scope === null ? skipToken : () => fetchForStore(scope.channelToken, readRequestToken, fetchAnswer),
    placeholderData: placeholderWithinStore(prefix.length, scope?.storeId ?? null)<T>,
    retry: retriesStoreSwitch,
  } as const;
}
