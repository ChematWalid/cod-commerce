import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import { CodOrderEntity } from './cod-order.entity';

/** Inventory's one write on an order: since when nothing of it is out of stock any more. */
@Injectable()
export class CodOrderGoodsWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async settle(scope: TenantScope, id: string, at: Date | null): Promise<void> {
    const goodsSettledAt = at === null ? Not(IsNull()) : IsNull();
    await this.orders.update(scope, { id, goodsSettledAt }, { goodsSettledAt: at });
  }
}
