import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ManualDiscountTotals } from '../../application/edit/ports';
import { OrderManualDiscountEntity } from '../manual-discount.entity';

/** The `order_manual_discount` rows (D4303) on `TenantRepository` (ADR 0002); Task 6 adds the add and remove paths. */
@Injectable()
export class TypeOrmManualDiscounts implements ManualDiscountTotals {
  private readonly discounts: TenantRepository<OrderManualDiscountEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.discounts = repositories.for(OrderManualDiscountEntity);
  }

  async totalOf(scope: TenantScope, codOrderId: string): Promise<number> {
    const row = await tenantQuery(scope, this.discounts, 'd')
      .select('COALESCE(SUM(d.amount), 0)::int', 'total')
      .andWhere('d.codOrderId = :codOrderId', { codOrderId })
      .getRawOne<{ total: number }>();
    return row?.total ?? 0;
  }
}
