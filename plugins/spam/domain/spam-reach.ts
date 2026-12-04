import type { StoreId } from '@cod/shared';

/**
 * What a caller may do with spam, store by store (D4510): the business's active stores and the stores where its roles
 * grant `orders.spam.view`, `.manage` and `.view-phone`. Roles are granted per store set, so each store is decided by
 * its own grant, never by the request's active store alone.
 */
export interface SpamReach {
  readonly businessStores: readonly StoreId[];
  readonly view: readonly StoreId[];
  readonly manage: readonly StoreId[];
  readonly viewPhone: readonly StoreId[];
}

/**
 * True when `granted` covers every active store of the business: business-wide lists and writes (blocks, bans,
 * trusted devices, never-hold numbers, D4506) need the key at that level, so a one-store role cannot change them.
 */
export function coversBusiness(reach: SpamReach, granted: readonly StoreId[]): boolean {
  return reach.businessStores.length > 0 && reach.businessStores.every((storeId) => granted.includes(storeId));
}

/**
 * The stores a request acts on: all of `granted`, or the one it names when granted there; null when it names a store
 * the caller holds no grant on (another business's included), which the API refuses.
 */
export function storesFor(granted: readonly StoreId[], storeId: string | undefined): readonly StoreId[] | null {
  if (storeId === undefined) return granted;
  const named = granted.find((candidate) => candidate === storeId);
  return named === undefined ? null : [named];
}
