import { deliveryRateOf, type ProductProfitsView, type ProductProfitsQuery, type TenantScope } from '@cod/shared';
import { perDeliveredOf } from '../domain/pnl';
import { pageOfRanked, rankedBy, type RankPosition, type RankWindow } from '../domain/ranking';
import { splitOf, type ViewFigures } from '../domain/view-figures';
import { ownRangeOf } from './report-range';
import type { ViewPorts, ViewSight } from './view-ports';

type Query = Omit<ProductProfitsQuery, 'cursor' | 'limit'>;
type ListedProducts = Omit<ProductProfitsView, 'nextCursor'> & { readonly next: RankPosition | null };

const moneyOf = ({ profit, delivered, isIncomplete }: ViewFigures) => ({
  profit,
  perDelivered: perDeliveredOf(profit, delivered, isIncomplete),
  incomplete: isIncomplete,
});

export class ProductProfitsService {
  constructor(private readonly ports: Pick<ViewPorts, 'views' | 'names' | 'stores' | 'signals'>) {}

  list(
    scope: TenantScope,
    { sort, view, spread, ...asked }: Query,
    window: RankWindow,
    { seesBuyPrices }: ViewSight,
  ): Promise<ListedProducts> {
    return this.ports.signals.measured('products', scope, async () => {
      const range = await ownRangeOf(this.ports.stores, scope, asked);
      const { inside, outside } = splitOf(await this.ports.views.ofProducts(scope, range, spread));
      const listed = view === 'losing' ? inside.filter(({ profit }) => profit < 0) : inside;
      const { rows, next } = pageOfRanked(rankedBy(sort, listed), window);
      const names = await this.ports.names.of(
        scope,
        rows.flatMap(({ key }) => key ?? []),
      );
      return {
        rows: rows.map((row) => ({
          productId: row.key,
          name: row.key === null ? null : (names.get(row.key) ?? null),
          delivered: row.delivered,
          deliveryRate: deliveryRateOf(row),
          collected: row.collected,
          ...(seesBuyPrices && moneyOf(row)),
        })),
        next,
        tiedToNoProduct: {
          collected: outside.collected,
          ...(seesBuyPrices && { profit: outside.profit, incomplete: outside.isIncomplete }),
        },
      };
    });
  }
}
