import type { PermissionKey } from '@cod/shared';

/**
 * The reach of a business-wide account (D5105): `@requirePermission` asks the active store only, and an account serves
 * every store. `C` is the API surface's request context.
 */
export interface EveryStoreGate<C> {
  /** Whether the caller holds `key` on every live store of the business. */
  holds(ctx: C, key: PermissionKey): Promise<boolean>;
  /** @throws a forbidden error when a live store of the business does not hold `key`. */
  assertHolds(ctx: C, key: PermissionKey): Promise<void>;
}

/** The injection token of the {@link EveryStoreGate}. */
export const EVERY_STORE_GATE = Symbol('CARRIERS_EVERY_STORE_GATE');
