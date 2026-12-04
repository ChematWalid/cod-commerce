import type { SpamSettingsInput, StoreId, TenantScope } from '@cod/shared';
import type { ListPage } from './spam-blocks.port';

/** An entry of a business-wide list (D4506): a never-hold number (E.164) or a trusted device key. */
export interface SpamListEntry {
  readonly id: string;
  readonly value: string;
  readonly createdAt: Date;
}

/** One business-wide list; every call names the scope's business only. */
export interface SpamListStore {
  find(scope: TenantScope, value: string): Promise<SpamListEntry | null>;
  /** Adds `value`; a concurrent add of the same value makes it answer the existing entry. */
  add(scope: TenantScope, value: string): Promise<SpamListEntry>;
  /** Deletes the entry; false when the business holds no such entry. */
  delete(scope: TenantScope, id: string): Promise<boolean>;
  list(scope: TenantScope, page: ListPage): Promise<SpamListEntry[]>;
  count(scope: TenantScope): Promise<number>;
}

/** A store's spam settings (D4505). */
export interface SpamSettingsStore {
  /** The settings the store saved, or null when it saved none. */
  find(scope: TenantScope, storeId: StoreId): Promise<SpamSettingsInput | null>;
  save(scope: TenantScope, storeId: StoreId, settings: SpamSettingsInput): Promise<void>;
}

/** Injection tokens of the ports above. */
export const ALLOWED_PHONES: unique symbol = Symbol('AllowedPhones');
export const TRUSTED_DEVICES: unique symbol = Symbol('TrustedDevices');
export const SPAM_SETTINGS: unique symbol = Symbol('SpamSettingsStore');
