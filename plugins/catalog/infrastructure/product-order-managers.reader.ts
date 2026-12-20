import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { ProductSettingsEntity } from './product-settings.entity';

/**
 * The order managers of a store's products (D4407), business-scoped with no actor, for distribution: the team-member
 * ids set in each product's settings. Reads on the scope's request context, so a pick reads inside its transaction.
 */
@Injectable()
export class ProductOrderManagersReader {
  private readonly settings: TenantRepository<ProductSettingsEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.settings = repositories.for(ProductSettingsEntity);
  }

  /**
   * The distinct team-member ids managing any of `productIds` (Vendure product ids, as an order's lines record them) in
   * `storeId`; none for another business's products.
   */
  async of(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<readonly string[]> {
    if (productIds.length === 0) return [];
    const rows = await this.settings.find(scope, {
      select: { orderManagerIds: true },
      where: { storeId, productId: In([...productIds]) },
    });
    return [...new Set(rows.flatMap((row) => row.orderManagerIds))];
  }
}
