import { CodOrderLocks, CodOrderRefundsReader } from '@cod/plugin-order-intake';
import { ReturnRefunds } from '@cod/plugin-returns';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RefundOrder } from '../../domain/dues/proposal';
import type { RefundSources, ReturnedGoodsRefund } from '../../domain/ports/refund-sources.port';

@Injectable()
export class RefundSourcesAdapter implements RefundSources {
  constructor(
    private readonly orders: CodOrderRefundsReader,
    private readonly locks: CodOrderLocks,
    private readonly refunds: ReturnRefunds,
  ) {}

  familiesOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, readonly RefundOrder[]>> {
    return this.orders.familiesOf(scope, codOrderIds);
  }

  lockOrders(tx: TenantScope, codOrderIds: readonly string[]): Promise<void> {
    return this.locks.byIdAscending(tx, codOrderIds);
  }

  refundsOfReturns(scope: TenantScope, codOrderId: string): Promise<readonly ReturnedGoodsRefund[]> {
    return this.refunds.ofOrder(scope, codOrderId);
  }

  creditStands(scope: TenantScope, exchangeOrderId: string): Promise<boolean> {
    return this.refunds.creditStands(scope, exchangeOrderId);
  }

  orderNumbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    return this.orders.numbersOf(scope, codOrderIds);
  }
}
