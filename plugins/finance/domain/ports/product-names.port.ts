import type { TenantScope } from '@cod/shared';

export interface ProductNames {
  of(scope: TenantScope, productIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
