import type { TenantScope } from '@cod/shared';
import type { RefundOrder } from '../dues/proposal';

export interface ReturnedGoodsRefund {
  readonly returnId: string;
  readonly amount: number;
  readonly processedAt: Date;
}

export interface RefundSources {
  familyOf(scope: TenantScope, codOrderId: string): Promise<readonly RefundOrder[]>;
  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void>;
  refundsOfReturns(scope: TenantScope, codOrderId: string): Promise<readonly ReturnedGoodsRefund[]>;
  creditStands(scope: TenantScope, exchangeOrderId: string): Promise<boolean>;
  orderNumbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
}
