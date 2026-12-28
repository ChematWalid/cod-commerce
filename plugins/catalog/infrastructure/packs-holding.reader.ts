import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { ProductVariant, type RequestContext } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import { PackOptionEntity } from './pack-option.entity';
import { requestScope } from './request-scope';
import { CatalogStoreContexts } from './store-context';

const POSITION_TAKES_VARIANT = `"variant"."id" = "held"."variantId"
  OR ("held"."variantId" IS NULL AND "variant"."productId" = "held"."productId")`;

export interface HoldingPack {
  readonly packVariantId: string;
  readonly productId: string;
}

/** Answers the pack variants a variant can go into, each once, by ascending pack variant. */
@Injectable()
export class PacksHoldingReader {
  private readonly options: TenantRepository<PackOptionEntity>;

  constructor(
    private readonly contexts: CatalogStoreContexts,
    repositories: TenantRepositoryFactory,
  ) {
    this.options = repositories.for(PackOptionEntity);
  }

  async of(ctx: RequestContext, scope: StoreScope, variantIds: readonly string[]): Promise<readonly HoldingPack[]> {
    await this.contexts.assertScope(ctx, scope);
    const ids = variantIds.map(parseCoreId).filter((id) => id !== undefined);
    if (ids.length === 0) return [];
    const rows = await tenantQuery(requestScope(asOperationContext(ctx), scope), this.options, 'held')
      .innerJoin(ProductVariant, 'variant', POSITION_TAKES_VARIANT)
      .select('held.packVariantId', 'packVariantId')
      .addSelect('held.packProductId', 'productId')
      .distinct(true)
      .andWhere('held.storeId = :storeId', { storeId: scope.storeId })
      .andWhere('variant.id IN (:...variantIds)', { variantIds: ids })
      .orderBy('held.packVariantId')
      .getRawMany<{ packVariantId: number; productId: number }>();
    return rows.map((row) => ({ packVariantId: String(row.packVariantId), productId: String(row.productId) }));
  }
}
