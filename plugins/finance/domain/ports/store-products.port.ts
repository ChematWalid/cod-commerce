import type { TenantScope } from '@cod/shared';

export interface StoreProducts {
  isInStore(scope: TenantScope, storeId: string, productId: string): Promise<boolean>;
  isInBusiness(scope: TenantScope, productId: string): Promise<boolean>;
}
