import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { ManualDiscount, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ManualDiscountRows, NewManualDiscount } from '../../application/discounts/manual-discount.service';
import type { ManualDiscountLister, ManualDiscountRow } from '../../domain/ports/order-detail.port';
import { OrderManualDiscountEntity } from '../manual-discount.entity';

/** The `order_manual_discount` rows (D4303) on `TenantRepository` (ADR 0002), in the caller's transaction. */
@Injectable()
export class TypeOrmManualDiscounts implements ManualDiscountRows, ManualDiscountLister {
  private readonly discounts: TenantRepository<OrderManualDiscountEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.discounts = repositories.for(OrderManualDiscountEntity);
  }

  async totalOf(scope: TenantScope, codOrderId: string): Promise<number> {
    const row = await tenantQuery(scope, this.discounts, 'd')
      .select('COALESCE(SUM(d.amount), 0)::int', 'total')
      .andWhere('d.codOrderId = :codOrderId', { codOrderId })
      .getRawOne<{ total: number }>();
    return row?.total ?? 0;
  }

  async listOf(scope: TenantScope, codOrderId: string): Promise<readonly ManualDiscountRow[]> {
    const rows = await this.discounts.find(scope, { where: { codOrderId }, order: { createdAt: 'ASC', id: 'ASC' } });
    return rows.map(({ id, amount, note, actorId, createdAt }) => ({ id, amount, note, actorId, createdAt }));
  }

  async add(scope: TenantScope, discount: NewManualDiscount): Promise<ManualDiscount> {
    const id = this.ids.next();
    const createdAt = new Date();
    await this.discounts.insert(scope, { ...discount, id, createdAt });
    const { amount, note, actorId } = discount;
    return { id, amount, note, actorId: String(actorId), createdAt };
  }

  async remove(scope: TenantScope, codOrderId: string, id: string): Promise<number | null> {
    const row = await this.discounts.findOne(scope, { id, codOrderId });
    if (row === null) return null;
    await this.discounts.delete(scope, { id, codOrderId });
    return row.amount;
  }
}
