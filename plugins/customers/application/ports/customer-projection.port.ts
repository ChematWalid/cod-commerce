import type { CodOrderState, SpamBlockReason, TenantScope } from '@cod/shared';
import type { BanAuthority } from '../../domain/customer-reach';
import type {
  BuyerAddress,
  BuyerOrder,
  BuyerContact,
  BuyerCounts,
  BuyerOrderPage,
  BuyerOrderQuery,
  CustomerCounterPatch,
  CustomerStandingPatch,
  PaidFoundParcel,
  PhoneStanding,
} from '../../domain/customer-row';

/** A buyer's orders, read from order-intake (D4701); customers never reads `cod_order`. */
export interface BuyerOrdersPort {
  /** The buyer's counters across the business; null when the phone has no order. */
  statsOf(scope: TenantScope, phoneE164: string): Promise<BuyerCounts | null>;
  /** The phone of the business's order; null for an unknown or another business's id. */
  phoneOf(scope: TenantScope, codOrderId: string): Promise<string | null>;
  /** Up to `limit` buyer phones of the business after `after`, ascending. */
  phonesAfter(scope: TenantScope, after: string | null, limit: number): Promise<readonly string[]>;
  /** A page of the buyer's orders in `storeIds`, newest first. */
  ordersOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phoneE164: string,
    query: BuyerOrderQuery,
  ): Promise<BuyerOrderPage>;
  madeForParcelsOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phoneE164: string,
    states: readonly CodOrderState[],
  ): Promise<readonly Pick<BuyerOrder, 'storeId' | 'orderNumber'>[]>;
  /** The buyer's orders made for found parcels that brought in cash, in every store of the business. */
  paidForParcelsOf(scope: TenantScope, phoneE164: string): Promise<readonly PaidFoundParcel[]>;
  /** The contact of each phone's latest order in `storeIds`; a phone without one there is left out. */
  contactsOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phones: readonly string[],
  ): Promise<readonly BuyerContact[]>;
  /** The addresses the buyer used in `storeIds`, most used first. */
  addressesOf(scope: TenantScope, storeIds: readonly string[], phoneE164: string): Promise<readonly BuyerAddress[]>;
}

/** A phone's ban, read and changed through spam's facade (D4704); spam decides who may change it. */
export interface BuyerBanPort {
  standingOf(scope: TenantScope, phoneE164: string): Promise<PhoneStanding | null>;
  /** True when `authority` may ban and unban a phone (spam's rule). */
  mayBan(authority: BanAuthority): boolean;
  /** Bans the phone in every store, committed in its own transaction; `created` false when it was banned already. */
  ban(
    scope: TenantScope,
    authority: BanAuthority,
    phoneE164: string,
    reason: SpamBlockReason,
  ): Promise<{ readonly created: boolean }>;
  /** Lifts the phone's ban; false when there was none. */
  unban(scope: TenantScope, authority: BanAuthority, phoneE164: string): Promise<boolean>;
}

/** The `cod_customer` rows; every call names the scope's business only. */
export interface CustomerStore {
  /** Makes the phone's row exist and locks it until the scope's transaction ends, so its writers take turns. */
  lock(scope: TenantScope, phoneE164: string): Promise<void>;
  writeCounters(scope: TenantScope, phoneE164: string, patch: CustomerCounterPatch): Promise<void>;
  writeStanding(scope: TenantScope, phoneE164: string, patch: CustomerStandingPatch): Promise<void>;
  /** Nulls the row's name and address when it holds no ban and no note: a phone without orders keeps no contact. */
  clearIdleContact(scope: TenantScope, phoneE164: string): Promise<void>;
  /** Up to `limit` phones after `after`, ascending, whose row was last written before `since`. */
  untouchedSince(scope: TenantScope, since: Date, after: string | null, limit: number): Promise<readonly string[]>;
}

/** Runs work in one transaction of the scope's business; `work` gets the transaction's scope. */
export interface CustomerTransactions {
  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}

/** Every business, a page at a time, each as a scope the rebuild runs in. */
export interface CustomerBusinesses {
  /** Up to `limit` businesses with an id above `afterId`, ascending. */
  after(afterId: string | undefined, limit: number): Promise<readonly TenantScope[]>;
}

/** Where the nightly rebuild keeps its place between runs: the last business it finished. */
export interface RebuildCursor {
  /** The last finished business id, or `undefined` for none (start from the first). */
  get(): Promise<string | undefined>;
  /** Remembers `businessId`; `undefined` forgets it (the pass reached the end). */
  set(businessId: string | undefined): Promise<void>;
}

/** Injection tokens of the ports above. */
export const BUYER_ORDERS: unique symbol = Symbol('BuyerOrdersPort');
export const BUYER_BANS: unique symbol = Symbol('BuyerBanPort');
export const CUSTOMER_STORE: unique symbol = Symbol('CustomerStore');
export const CUSTOMER_TRANSACTIONS: unique symbol = Symbol('CustomerTransactions');
export const CUSTOMER_BUSINESSES: unique symbol = Symbol('CustomerBusinesses');
export const REBUILD_CURSOR: unique symbol = Symbol('RebuildCursor');
