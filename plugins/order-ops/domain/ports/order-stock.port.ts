import type { OrderStockLine, TenantScope } from '@cod/shared';

export interface OrderStockReads {
  of(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly Required<OrderStockLine>[]>;
}
