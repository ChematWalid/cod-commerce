import type { StoreId, TenantScope } from '@cod/shared';

/** The one Vendure stock location of a store, found by the id on the store's row; throws when the store has none. */
export abstract class StoreStockLocations {
  abstract locationOf(scope: TenantScope, storeId: StoreId): Promise<number>;
}
