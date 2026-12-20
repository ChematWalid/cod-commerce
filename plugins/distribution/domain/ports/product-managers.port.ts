import type { TenantScope } from '@cod/shared';

/** The order managers set on a store's products (D4407). */
export interface ProductManagers {
  /** The distinct team-member ids (not administrator ids) managing any of `productIds` in `storeId`. */
  of(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<readonly string[]>;
}
