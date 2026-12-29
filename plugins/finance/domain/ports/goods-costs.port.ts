import type { TenantScope } from '@cod/shared';

export interface GoodsCosts {
  ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, number | null>>;
}
