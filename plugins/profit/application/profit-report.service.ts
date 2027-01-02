import {
  BUSINESS_TIME_ZONE,
  dayStartIn,
  daysAfter,
  type Pnl,
  type ProfitHealthItem,
  type ProfitHealthView,
  type ProfitRangeQuery,
  StoreNotFoundError,
  type TenantScope,
} from '@cod/shared';
import { checklistOf, unpricedProductsIn } from '../domain/checklist';
import { pnlOf } from '../domain/pnl';
import type { ReportRow } from '../domain/report-facts';
import type { ReportPorts, ReportRange, ReportSight } from './report-ports';

const rangeOf = ({ from, to, storeId }: ProfitRangeQuery): ReportRange => ({
  from: dayStartIn(from, BUSINESS_TIME_ZONE),
  before: dayStartIn(daysAfter(to, 1), BUSINESS_TIME_ZONE),
  storeId,
});

export class ProfitReportService {
  constructor(private readonly ports: ReportPorts) {}

  report(scope: TenantScope, query: ProfitRangeQuery, { seesCategories, ...sight }: ReportSight): Promise<Pnl> {
    return this.ports.signals.measured('report', scope, async () => {
      const range = await this.ownRangeOf(scope, query);
      const rows = await this.ports.reads.rows(scope, range);
      const orders = await this.ports.reads.orders(scope, range);
      const { length: missingCount } = await this.checklist(scope, range, rows, sight);
      const { from, to, storeId } = query;
      return pnlOf({
        days: { from, to },
        isOneStore: storeId !== undefined,
        rows,
        orders,
        missingCount,
        seesCategories,
      });
    });
  }

  health(scope: TenantScope, query: ProfitRangeQuery, sight: ReportSight): Promise<ProfitHealthView> {
    return this.ports.signals.measured('health', scope, async () => {
      const range = await this.ownRangeOf(scope, query);
      const items = await this.checklist(scope, range, await this.ports.reads.rows(scope, range), sight);
      return { items, missingCount: items.length };
    });
  }

  private async ownRangeOf(scope: TenantScope, query: ProfitRangeQuery): Promise<ReportRange> {
    const { storeId } = query;
    if (storeId !== undefined && !(await this.ports.stores.has(scope, storeId))) throw new StoreNotFoundError();
    return rangeOf(query);
  }

  private async checklist(
    scope: TenantScope,
    range: ReportRange,
    rows: readonly ReportRow[],
    { seesRefunds }: Pick<ReportSight, 'seesRefunds'>,
  ): Promise<readonly ProfitHealthItem[]> {
    const { reads, refunds, fixedCosts } = this.ports;
    return checklistOf({
      'buy-prices': unpricedProductsIn(rows),
      'fixed-costs': Number(await fixedCosts.areUntold(scope)),
      'missing-units': await reads.missingUnits(scope, range),
      'refunds-owed': seesRefunds ? await refunds.owedCount(scope, range) : 0,
    });
  }
}
