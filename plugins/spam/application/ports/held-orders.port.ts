import type {
  HeldDeviceListQuery,
  HeldDeviceRecord,
  HeldOrderListQuery,
  HeldOrderRecord,
  HeldStoreCount,
  HoldReleaseResult,
  StoreId,
  TenantScope,
} from '@cod/shared';

/**
 * Order-intake's held submits (D4500) as the spam review reads and acts on them: only `storeIds` of the scope's
 * business, so a hold of another store or business reads as unknown.
 */
export interface HeldOrdersPort {
  list(scope: TenantScope, storeIds: readonly StoreId[], query: HeldOrderListQuery): Promise<HeldOrderRecord[]>;
  devices(scope: TenantScope, storeIds: readonly StoreId[], query: HeldDeviceListQuery): Promise<HeldDeviceRecord[]>;
  counts(scope: TenantScope, storeIds: readonly StoreId[]): Promise<readonly HeldStoreCount[]>;
  /** Deletes the hold; false when it is not one of the stores' (or already gone). */
  discard(scope: TenantScope, storeIds: readonly StoreId[], holdId: string): Promise<boolean>;
  /** Places the hold as a pending order (D4507). */
  release(scope: TenantScope, storeIds: readonly StoreId[], holdId: string): Promise<HoldReleaseResult>;
}

/** Injection token of the {@link HeldOrdersPort}. */
export const HELD_ORDERS: unique symbol = Symbol('HeldOrdersPort');
