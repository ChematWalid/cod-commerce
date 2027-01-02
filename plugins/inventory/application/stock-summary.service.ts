import type { StockSummaryView, StockTotalView, TenantScope } from '@cod/shared';
import type { StockTotal } from '../domain/inventory-totals';
import type { StockReach, StockRows, StockTotals } from '../domain/ports/stock-reads.port';

export interface StockSummaryPorts {
  readonly rows: Pick<StockRows, 'standingOf'>;
  readonly totals: StockTotals;
}

export class StockSummaryService {
  constructor(private readonly ports: StockSummaryPorts) {}

  async of(scope: TenantScope, { storeIds, pricedStoreIds }: StockReach): Promise<StockSummaryView> {
    const seesPrices = storeIds.every((storeId) => pricedStoreIds.has(storeId));
    const { onShelf, sellable, atCarrier, damaged } = await this.ports.totals.totalsOf(scope, storeIds);
    const { lowCount, outCount } = await this.ports.rows.standingOf(scope, storeIds);
    return {
      onShelf: totalViewOf(onShelf, seesPrices),
      sellable: totalViewOf(sellable, seesPrices),
      atCarrier: totalViewOf(atCarrier, seesPrices),
      damaged: totalViewOf(damaged, seesPrices),
      lowCount,
      outCount,
    };
  }
}

export const totalViewOf = ({ units, value, unitsWithoutPrice }: StockTotal, seesPrices: boolean): StockTotalView => ({
  units,
  ...(seesPrices ? { value: String(value), unitsWithoutPrice } : {}),
});
