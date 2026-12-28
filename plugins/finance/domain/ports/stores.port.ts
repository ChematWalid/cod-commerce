import type { TenantScope } from '@cod/shared';

export interface Stores {
  has(scope: TenantScope, storeId: string): Promise<boolean>;
}
