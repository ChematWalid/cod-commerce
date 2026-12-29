import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { ProductVariant, type RequestContext } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
import { pinnedElsewhereSql } from './pack-choices.sql';
import { PackOptionEntity } from './pack-option.entity';
import { requestScope } from './request-scope';
import { soldOutSql } from './sold-out.sql';
import { CatalogStoreContexts } from './store-context';

const IS_SOLD_OUT = soldOutSql({
  productId: '"part"."packProductId"',
  businessId: ':soldOutBusinessId',
  storeId: ':storeId',
  channelId: ':channelId',
});

const MAY_FILL_THE_PLACE = `"variant"."productId" = "part"."productId"
  AND ("part"."variantId" IS NULL OR "part"."variantId" = "variant"."id")`;

const PINNED_ELSEWHERE = pinnedElsewhereSql({ held: '"part"', variant: '"variant"' }, '"catalog_pack_option"');

export interface HoldingPack {
  readonly productId: string;
  readonly soldOut: boolean;
}

/** Answers what the packs of a store hold: the packs of a product, and the units a pack needs of a variant. */
@Injectable()
export class PacksHoldingReader {
  private readonly options: TenantRepository<PackOptionEntity>;

  constructor(
    private readonly contexts: CatalogStoreContexts,
    repositories: TenantRepositoryFactory,
  ) {
    this.options = repositories.for(PackOptionEntity);
  }

  async of(ctx: RequestContext, scope: StoreScope, productId: string): Promise<readonly HoldingPack[]> {
    await this.contexts.assertScope(ctx, scope);
    const id = parseCoreId(productId);
    if (id === undefined) return [];
    const rows = await tenantQuery(requestScope(asOperationContext(ctx), scope), this.options, 'part')
      .select('part.packProductId', 'productId')
      .addSelect(IS_SOLD_OUT, 'soldOut')
      .andWhere('part.storeId = :storeId', { storeId: scope.storeId })
      .andWhere('part.productId = :productId', { productId: id })
      .setParameters({ soldOutBusinessId: scope.businessId, channelId: ctx.channelId })
      .groupBy('part.packProductId')
      .orderBy('part.packProductId')
      .getRawMany<{ productId: number; soldOut: boolean }>();
    return rows.map((row) => ({ productId: String(row.productId), soldOut: row.soldOut }));
  }

  async isHeld(ctx: RequestContext, scope: StoreScope, productId: string): Promise<boolean> {
    await this.contexts.assertScope(ctx, scope);
    const id = parseCoreId(productId);
    if (id === undefined) return false;
    return tenantQuery(requestScope(asOperationContext(ctx), scope), this.options, 'part')
      .andWhere('part.storeId = :storeId', { storeId: scope.storeId })
      .andWhere('part.productId = :productId', { productId: id })
      .getExists();
  }

  async unitsNeededOf(
    ctx: RequestContext,
    scope: StoreScope,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    const ids = variantIds.map(parseCoreId).filter((id) => id !== undefined);
    if (ids.length === 0) return new Map();
    const rows = await tenantQuery(requestScope(asOperationContext(ctx), scope), this.options, 'part')
      .innerJoin(ProductVariant, 'variant', MAY_FILL_THE_PLACE)
      .select('"variant"."id"', 'variantId')
      .addSelect(`max("part"."quantity" + ${PINNED_ELSEWHERE})::int`, 'units')
      .andWhere('part.storeId = :storeId', { storeId: scope.storeId })
      .andWhere('"variant"."id" IN (:...ids)', { ids })
      .groupBy('"variant"."id"')
      .getRawMany<{ variantId: number; units: number }>();
    return new Map(rows.map(({ variantId, units }) => [String(variantId), units]));
  }
}
