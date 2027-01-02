import { deliveryRateOf, type TenantScope, type WilayaProfitsView, type WilayaProfitsQuery } from '@cod/shared';
import { perDeliveredOf } from '../domain/pnl';
import { type Ranked, rankedBy } from '../domain/ranking';
import { profitBeforeAdsOf, splitOf, type ViewFigures } from '../domain/view-figures';
import { nameOfOwnProduct } from './own-product';
import { ownRangeOf } from './report-range';
import type { ViewPorts, ViewSight } from './view-ports';

const moneyOf = (row: ViewFigures) => ({
  profitBeforeAds: profitBeforeAdsOf(row),
  perDelivered: perDeliveredOf(profitBeforeAdsOf(row), row.delivered, row.isIncomplete),
  incomplete: row.isIncomplete,
});

export class WilayaProfitsService {
  constructor(private readonly ports: ViewPorts) {}

  list(
    scope: TenantScope,
    productId: string,
    { sort, ...asked }: WilayaProfitsQuery,
    { seesBuyPrices }: ViewSight,
  ): Promise<WilayaProfitsView> {
    return this.ports.signals.measured('wilayas', scope, async () => {
      const range = await ownRangeOf(this.ports.stores, scope, asked);
      const productName = await nameOfOwnProduct(this.ports.names, scope, productId);
      const { inside, outside } = splitOf(await this.ports.views.ofWilayas(scope, range, productId));
      const viewOf = (row: Ranked) => ({
        wilayaCode: row.key ?? '',
        delivered: row.delivered,
        deliveryRate: deliveryRateOf(row),
        collected: row.collected,
        ...(seesBuyPrices && moneyOf(row)),
      });
      return {
        productName,
        rows: rankedBy(sort, inside).map(viewOf),
        ...(seesBuyPrices && {
          withoutOrder: { profit: profitBeforeAdsOf(outside), incomplete: outside.isIncomplete },
        }),
      };
    });
  }
}
