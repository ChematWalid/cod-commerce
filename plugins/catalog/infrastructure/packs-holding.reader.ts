import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { parseCoreId } from '../domain/core-id';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';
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

export interface HoldingPack {
  readonly productId: string;
  readonly soldOut: boolean;
}

/** Answers the packs of a store that hold a product, each once, with whether each is sold out now. */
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
}
