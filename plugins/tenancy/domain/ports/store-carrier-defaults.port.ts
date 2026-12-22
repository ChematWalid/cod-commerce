import type { TenantScope } from '@cod/shared';

/**
 * Lets the carriers plugin drop a deleted carrier account from the stores that use it by default (D5105), in the
 * transaction `scope` carries. An abstract class: plugins inject it by type.
 */
export abstract class StoreCarrierDefaults {
  /** Clears the default carrier of every store of the scope's business that is `carrierId`. */
  abstract clear(scope: TenantScope, carrierId: string): Promise<void>;
}
