import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CodOrderEntity } from './cod-order.entity';

export interface ProductAd {
  readonly adId: string;
  readonly campaign: string | null;
  readonly orders: number;
}

const AD_ID_SQL = `placed."attribution" ->> 'adId'`;
const LATEST_CAMPAIGN_SQL = `(ARRAY_AGG(placed."attribution" ->> 'utmCampaign' ORDER BY placed."createdAt" DESC, placed."id" DESC))[1]`;
const HOLDS_PRODUCT_SQL = `EXISTS (SELECT 1 FROM "cod_order_item" item
  WHERE item."businessId" = placed."businessId" AND item."codOrderId" = placed."id" AND item."productId" = :productId)`;

/** The ads that brought a product's orders, most orders first, each with its latest campaign name; it checks no permission. */
@Injectable()
export class ProductAdIdsReader {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async of(scope: TenantScope, productId: string): Promise<readonly ProductAd[]> {
    const ads = await tenantQuery(scope, this.orders, 'placed')
      .select(AD_ID_SQL, 'adId')
      .addSelect(LATEST_CAMPAIGN_SQL, 'campaign')
      .addSelect('COUNT(*)', 'orders')
      .andWhere(`${AD_ID_SQL} IS NOT NULL`)
      .andWhere(HOLDS_PRODUCT_SQL, { productId })
      .groupBy(AD_ID_SQL)
      .orderBy('orders', 'DESC')
      .addOrderBy('"adId"', 'ASC')
      .getRawMany<{ readonly adId: string; readonly campaign: string | null; readonly orders: string }>();
    return ads.map(({ adId, campaign, orders }) => ({ adId, campaign, orders: Number(orders) }));
  }
}
