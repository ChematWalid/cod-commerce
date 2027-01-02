import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { COUNT_STOCK_REASONS, type StockReason } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CountedProducts } from '../../domain/ports/counted-products.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import { InventoryMovementEntity } from '../inventory-movement.entity';

const NAMED_BY_A_MEMBER: readonly StockReason[] = ['received', ...COUNT_STOCK_REASONS];

@Injectable()
export class CountedProductsQuery implements CountedProducts {
  private readonly movements: TenantRepository<InventoryMovementEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.movements = repositories.for(InventoryMovementEntity);
  }

  async namesOf({ scope, storeId }: StoreScope, variantIds: readonly string[]) {
    const rows = await tenantQuery(scope, this.movements, 'movement')
      .andWhere('movement.storeId = :storeId AND movement.variantId = ANY(:variantIds)', {
        storeId,
        variantIds: [...variantIds],
      })
      .andWhere('movement.reason = ANY(:reasons)', { reasons: [...NAMED_BY_A_MEMBER] })
      .distinctOn(['movement.variantId'])
      .select('movement.variantId', 'variantId')
      .addSelect('movement.itemName', 'name')
      .orderBy('movement.variantId')
      .addOrderBy('movement.recordedAt', 'DESC')
      .getRawMany<{ readonly variantId: number; readonly name: string }>();
    return new Map(rows.map(({ variantId, name }) => [String(variantId), name]));
  }
}
