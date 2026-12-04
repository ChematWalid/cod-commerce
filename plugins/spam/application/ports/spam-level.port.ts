import type { SpamLevel, StoreId, TenantScope } from '@cod/shared';

/** Reads a store's protection level (D4505). */
export interface SpamLevelPort {
  /** The level the store saved, or null when it saved no spam settings. */
  levelOf(scope: TenantScope, storeId: StoreId): Promise<SpamLevel | null>;
}

/** Injection token of the {@link SpamLevelPort}. */
export const SPAM_LEVEL: unique symbol = Symbol('SpamLevelPort');
