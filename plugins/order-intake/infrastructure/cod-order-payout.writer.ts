import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { PayoutState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Any } from 'typeorm';
import type { HeldOrder } from '../domain/held-cash';
import { CodOrderEntity } from './cod-order.entity';
import { requireTransaction } from './cod-order-locks';
import { heldQuery, selectHeldOrders } from './held-orders.sql';

/** The one writer of `cod_order.payoutState`, in the caller's transaction (D6312). */
@Injectable()
export class CodOrderPayoutWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async lockAllHeldByIdAscending(tx: TenantScope, carrierAccountId: string): Promise<readonly HeldOrder[]> {
    requireTransaction(this.orders, tx);
    return selectHeldOrders(
      heldQuery(tx, this.orders)
        .andWhere('held."carrierAccountId" = :carrierAccountId', { carrierAccountId })
        .setLock('pessimistic_write'),
    );
  }

  async mark(tx: TenantScope, codOrderIds: readonly string[], state: PayoutState | null): Promise<void> {
    if (codOrderIds.length === 0) return;
    requireTransaction(this.orders, tx);
    const marked = await this.orders.update(tx, { id: Any([...codOrderIds]) }, { payoutState: state });
    if (marked !== codOrderIds.length) {
      throw new Error(`Marked ${String(marked)} of ${String(codOrderIds.length)} orders of a payout`);
    }
  }
}
