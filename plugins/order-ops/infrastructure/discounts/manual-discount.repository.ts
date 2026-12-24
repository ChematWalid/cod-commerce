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
import type { ManualDiscountLister, ManualDiscountRow, OrderKey } from '../../domain/ports/order-detail.port';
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

  async totalOf(scope: TenantScope, { id, storeId }: OrderKey): Promise<number> {
    const row = await tenantQuery(scope, this.discounts, 'd')
      .select('COALESCE(SUM(d.amount), 0)::int', 'total')
      .andWhere('d.storeId = :storeId AND d.codOrderId = :id', { storeId, id })
      .getRawOne<{ total: number }>();
    return row?.total ?? 0;
  }

  async listOf(scope: TenantScope, { id: codOrderId, storeId }: OrderKey): Promise<readonly ManualDiscountRow[]> {
    const rows = await this.discounts.find(scope, {
      where: { storeId, codOrderId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return rows.map(({ id, amount, note, actorId, createdAt }) => ({ id, amount, note, actorId, createdAt }));
  }

  async add(scope: TenantScope, discount: NewManualDiscount): Promise<ManualDiscount> {
    const id = this.ids.next();
    const createdAt = new Date();
    await this.discounts.insert(scope, { ...discount, id, createdAt });
    const { amount, note, actorId } = discount;
    return { id, amount, note, actorId: String(actorId), createdAt };
  }

  async remove(scope: TenantScope, order: OrderKey, id: string): Promise<number | null> {
    const where = { id, storeId: order.storeId, codOrderId: order.id };
    const row = await this.discounts.findOne(scope, where);
    if (row === null) return null;
    await this.discounts.delete(scope, where);
    return row.amount;
  }
}
