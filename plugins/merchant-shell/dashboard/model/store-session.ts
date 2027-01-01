import type { SwitchableStoreView } from './types';

/** What the store session reads. */
export interface StoreSessionInput {
  readonly activeChannelId: string;
  readonly stores: readonly SwitchableStoreView[];
  readonly contentLanguage: string;
}

/** What the store session should do next; empty when nothing is needed. */
export interface StoreSessionAction {
  readonly switchTo?: string;
  readonly contentLanguage?: string;
}

/**
 * Keeps the session on a store the merchant can use (D86): an active channel outside the list (archived, or access
 * removed) moves to the first store. A store offers exactly its own language (D7), so any other content language
 * moves to it. The stock rule only runs while the stock channel switcher is mounted, which is never for a merchant.
 */
export function nextStoreAction({ activeChannelId, stores, contentLanguage }: StoreSessionInput): StoreSessionAction {
  const active = stores.find((store) => store.channelId === activeChannelId);
  if (active === undefined) {
    const first = stores[0];
    return first === undefined ? {} : { switchTo: first.channelId };
  }
  return contentLanguage === active.language ? {} : { contentLanguage: active.language };
}

/** The part of the switchable stores query that the store rules read. */
export interface StoreListAnswer {
  readonly data?: { readonly stores: readonly SwitchableStoreView[] } | undefined;
  readonly isPlaceholderData: boolean;
}

/**
 * The stores a rule may act on: none while the list is a placeholder. The dashboard keeps the previous channel's list
 * until the new one answers, and a store created since is missing from it, which would move the merchant back (issue 700).
 */
export function settledStoresOf({
  data,
  isPlaceholderData,
}: StoreListAnswer): readonly SwitchableStoreView[] | undefined {
  return isPlaceholderData ? undefined : data?.stores;
}

export const staysOnChannel = (activeChannelId: string, stores: readonly SwitchableStoreView[]): boolean =>
  stores.length === 0 || stores.some((store) => store.channelId === activeChannelId);

export interface SessionInput extends StoreListAnswer {
  readonly isError: boolean;
  readonly isSuccess: boolean;
  readonly held: readonly SwitchableStoreView[] | undefined;
}

export interface SessionHealth {
  readonly needsRefresh: boolean;
  readonly isHealthy: boolean;
}

export function sessionHealthOf({ isError, isSuccess, held, ...list }: SessionInput): SessionHealth {
  const listed = settledStoresOf(list);
  const isBehind = listed !== undefined && listed.length > 0 && held?.length === 0;
  return { needsRefresh: isError || isBehind, isHealthy: isSuccess && listed !== undefined && !isBehind };
}

export interface StoreChoice extends StoreListAnswer {
  readonly activeChannelId: string | undefined;
  readonly hasNoChannel: boolean;
  readonly isError: boolean;
}

export function isStoreChosen({ activeChannelId, hasNoChannel, isError, ...list }: StoreChoice): boolean {
  if (hasNoChannel) return true;
  if (activeChannelId === undefined) return false;
  if (isError) return true;
  const stores = settledStoresOf(list);
  return stores !== undefined && staysOnChannel(activeChannelId, stores);
}
