import type { Snowflake, StoreId, TenantScope } from '@cod/shared';

/**
 * The carrier account a store dispatches with by default (D5105): order intake reads it, and the carriers plugin drops
 * a deleted account from the stores that use it. Both join the transaction `scope` carries. An abstract class: plugins
 * inject it by type.
 */
export abstract class StoreCarrierDefaults {
  /** The default carrier of the business's store `storeId`; null for none, or for another business's store. */
  abstract defaultOf(scope: TenantScope, storeId: StoreId): Promise<Snowflake | null>;
  /** Clears the default carrier of every store of the scope's business that is `carrierId`. */
  abstract clear(scope: TenantScope, carrierId: string): Promise<void>;
}
