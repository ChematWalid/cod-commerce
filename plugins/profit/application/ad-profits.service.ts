import {
  type AdProfitsView,
  deliveryRateOf,
  type ProfitRangeQuery,
  type TenantScope,
  wholeQuotientOf,
} from '@cod/shared';
import { rankedByOrders } from '../domain/ranking';
import { breakEvenOf, splitOf, type ViewFigures } from '../domain/view-figures';
import { nameOfOwnProduct } from './own-product';
import { ownRangeOf } from './report-range';
import type { ViewPorts, ViewSight } from './view-ports';

const moneyOf = ({ profit, adCost, placed, isIncomplete }: ViewFigures) => ({
  adCost,
  costPerOrder: adCost === null || placed === 0 ? null : wholeQuotientOf(adCost, placed),
  profitAfterAds: profit,
  incomplete: isIncomplete,
});

export class AdProfitsService {
  constructor(private readonly ports: ViewPorts) {}

  list(
    scope: TenantScope,
    productId: string,
    asked: ProfitRangeQuery,
    { seesBuyPrices }: ViewSight,
  ): Promise<AdProfitsView> {
    return this.ports.signals.measured('ads', scope, async () => {
      const range = await ownRangeOf(this.ports.stores, scope, asked);
      const productName = await nameOfOwnProduct(this.ports.names, scope, productId);
      const split = splitOf(await this.ports.views.ofAds(scope, range, productId));
      const ads = await this.ports.ads.of(scope, productId);
      const campaigns = new Map(ads.map(({ adId, campaign }) => [adId, campaign]));
      return {
        productName,
        rows: rankedByOrders(split.inside).map((row) => ({
          adId: row.key,
          campaign: row.key === null ? null : (campaigns.get(row.key) ?? null),
          orders: row.placed,
          delivered: row.delivered,
          deliveryRate: deliveryRateOf(row),
          collected: row.collected,
          ...(seesBuyPrices && moneyOf(row)),
        })),
        ...(seesBuyPrices && { breakEven: breakEvenOf(split), withoutOrder: split.outside.profit }),
      };
    });
  }
}
