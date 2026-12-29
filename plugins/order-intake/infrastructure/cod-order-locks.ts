import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CodOrderEntity } from './cod-order.entity';

export function requireTransaction(orders: TenantRepository<CodOrderEntity>, tx: TenantScope): void {
  if (!orders.inTransaction(tx)) throw new Error('Orders are locked and marked inside the transaction that needs them');
}

/** Locks `cod_order` rows in the one order every flow that takes several of them uses (D6336), until the caller's transaction ends. */
@Injectable()
export class CodOrderLocks {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async byIdAscending(tx: TenantScope, codOrderIds: readonly string[]): Promise<void> {
    if (codOrderIds.length === 0) return;
    requireTransaction(this.orders, tx);
    await tenantQuery(tx, this.orders, 'locked')
      .select('locked.id', 'id')
      .andWhere('locked.id = ANY(:codOrderIds)', { codOrderIds })
      .orderBy('locked.id', 'ASC')
      .setLock('pessimistic_write')
      .getRawMany();
  }
}
