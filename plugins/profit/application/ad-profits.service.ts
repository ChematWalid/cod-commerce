import {
  ADS_LISTED_MAX,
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
      const ranked = rankedByOrders(split.inside);
      const listed = ranked.filter(({ key }, at) => key === null || at < ADS_LISTED_MAX);
      return {
        productName,
        unlisted: ranked.length - listed.length,
        rows: listed.map((row) => ({
          adId: row.key,
          campaign: row.campaign ?? null,
          orders: row.placed,
          delivered: row.delivered,
          deliveryRate: deliveryRateOf(row),
          collected: row.collected,
          ...(seesBuyPrices && moneyOf(row)),
        })),
        ...(seesBuyPrices && {
          breakEven: breakEvenOf(split),
          withoutOrder: { profit: split.outside.profit, incomplete: split.outside.isIncomplete },
        }),
      };
    });
  }
}
