import type { StoreId, TenantScope } from '@cod/shared';
import { CustomersForbiddenError } from './errors';

/**
 * What a caller may do with customers, store by store (D4703, D4704): the business's active stores and the stores
 * where its roles grant `orders.customers.view` and `.manage`, `orders.spam.view-phone` and `orders.spam.manage`.
 * Roles are granted per store set, so each store is decided by its own grant, never by the active store alone.
 */
export interface CustomerReach {
  readonly businessStores: readonly StoreId[];
  readonly view: readonly StoreId[];
  readonly manage: readonly StoreId[];
  readonly viewPhone: readonly StoreId[];
  readonly spamManage: readonly StoreId[];
  readonly spamView: readonly StoreId[];
}

/** The caller of a customers use case: its business scope and its reach. */
export interface CustomerCaller {
  readonly scope: TenantScope;
  readonly reach: CustomerReach;
}

/** True when `granted` covers every active store of the business. */
export function coversBusiness(reach: CustomerReach, granted: readonly StoreId[]): boolean {
  return reach.businessStores.length > 0 && reach.businessStores.every((storeId) => granted.includes(storeId));
}

/** Where the caller holds the keys spam's phone ban needs (D4704), as spam's facade checks them. */
export interface BanAuthority {
  readonly businessStores: readonly StoreId[];
  readonly manage: readonly StoreId[];
  readonly viewPhone: readonly StoreId[];
}

/** The ban authority of `reach`: `orders.spam.manage` and `.view-phone`, store by store. */
export const banAuthorityOf = (reach: CustomerReach): BanAuthority => ({
  businessStores: reach.businessStores,
  manage: reach.spamManage,
  viewPhone: reach.viewPhone,
});

/** Full phones only with `orders.spam.view-phone` on every store (spam's rule, D4510); else `maskPhone`. */
export const seesPhones = (reach: CustomerReach): boolean => coversBusiness(reach, reach.viewPhone);

/**
 * The stores a customer must have ordered in for the caller to see it (D4710): null for a caller granted on every
 * store (every customer, a ban-only row included), else the granted stores.
 * @throws CustomersForbiddenError when `granted` is empty
 */
export function reachStoresOf(reach: CustomerReach, granted: readonly StoreId[]): readonly StoreId[] | null {
  if (granted.length === 0) throw new CustomersForbiddenError();
  return coversBusiness(reach, granted) ? null : granted;
}

/** True when a customer who ordered in `storeIds` is within `stores` ({@link reachStoresOf}). */
export const isWithin = (stores: readonly StoreId[] | null, storeIds: readonly string[]): boolean =>
  stores === null || storeIds.some((storeId) => stores.some((granted) => granted === storeId));

/** The store a filter names, when granted. @throws CustomersForbiddenError otherwise (another business's included) */
export function requireGranted(granted: readonly StoreId[], storeId: string): StoreId {
  const named = granted.find((candidate) => candidate === storeId);
  if (named === undefined) throw new CustomersForbiddenError();
  return named;
}

/**
 * Whether the caller may learn a ban standing (`isBanned`, its reason and date, the Blocked tab): spam's facade keeps it
 * from a one-store or masked caller, so only one holding ban authority (`mayBan`) or `orders.spam.view` on every
 * store sees it (D4718).
 */
export const seesStanding = (reach: CustomerReach, mayBan: boolean): boolean =>
  mayBan || coversBusiness(reach, reach.spamView);

/** Whether the caller may write the note of a customer who ordered in `storeIds`, the note endpoint's own rule. */
export const mayEditNoteOf = (reach: CustomerReach, storeIds: readonly string[]): boolean =>
  reach.manage.length > 0 && isWithin(reachStoresOf(reach, reach.manage), storeIds);

/**
 * Whether the caller may block or unblock a customer who ordered in `storeIds`, the block endpoint's own rule:
 * `orders.customers.manage` on one of those stores and spam's ban authority (`mayBan`).
 */
export const mayBlockOf = (reach: CustomerReach, mayBan: boolean, storeIds: readonly string[]): boolean =>
  mayBan && mayEditNoteOf(reach, storeIds);
