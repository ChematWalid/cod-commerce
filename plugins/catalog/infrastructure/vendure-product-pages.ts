import { Injectable } from '@nestjs/common';
import { ListQueryBuilder, Product, type RequestContext } from '@vendure/core';
import { IsNull, type SelectQueryBuilder } from 'typeorm';
import type { CoreId } from '../domain/core-id';
import type { ProductCriteria } from '../domain/ports/product-catalog.port';
import type { ProductIdPage, ProductWalk } from '../domain/ports/product-lookup.port';
import { soldOutSql } from './sold-out.sql';
import { listOptionsOf } from './vendure-product-list-options';
import { coreIdOf } from './vendure-product-mapper';

const IS_SOLD_OUT = soldOutSql({
  productId: '"product"."id"',
  businessId: ':soldOutBusinessId',
  storeId: ':soldOutStoreId',
  channelId: ':soldOutChannelId',
});

@Injectable()
export class VendureProductPages {
  constructor(private readonly lists: ListQueryBuilder) {}

  async idsOf(ctx: RequestContext, criteria: ProductCriteria): Promise<ProductIdPage> {
    if (criteria.productIds?.length === 0) return { ids: [], totalItems: 0 };
    const [products, totalItems] = await this.matching(ctx, criteria).getManyAndCount();
    return { ids: products.map(({ id }) => coreIdOf(id)), totalItems };
  }

  async idsAfter(ctx: RequestContext, { after, ...criteria }: ProductWalk): Promise<readonly CoreId[]> {
    const page = this.matching(ctx, { ...criteria, sort: 'id-asc', skip: 0 });
    if (after !== undefined) page.andWhere('"product"."id" > :after', { after });
    return (await page.getMany()).map(({ id }) => coreIdOf(id));
  }

  private matching(ctx: RequestContext, criteria: ProductCriteria): SelectQueryBuilder<Product> {
    const page = this.lists.build(Product, listOptionsOf(criteria), {
      ctx,
      channelId: ctx.channelId,
      where: { deletedAt: IsNull() },
      entityAlias: 'product',
    });
    if (criteria.soldOut === undefined) return page;
    const { scope, is } = criteria.soldOut;
    return page.andWhere(`${IS_SOLD_OUT} = :isSoldOut`, {
      isSoldOut: is,
      soldOutBusinessId: scope.businessId,
      soldOutStoreId: scope.storeId,
      soldOutChannelId: ctx.channelId,
    });
  }
}
