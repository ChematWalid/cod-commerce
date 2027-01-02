import type { Pnl, ProfitHealthItem, ProfitHealthView, ProfitRangeQuery, TenantScope } from '@cod/shared';
import { checklistOf, unpricedProductsIn } from '../domain/checklist';
import { pnlOf } from '../domain/pnl';
import type { ReportRow } from '../domain/report-facts';
import type { ReportPorts, ReportRange, ReportSight } from './report-ports';
import { isOver, ownRangeOf } from './report-range';

export class ProfitReportService {
  constructor(private readonly ports: ReportPorts) {}

  report(scope: TenantScope, query: ProfitRangeQuery, { seesExpenses, ...sight }: ReportSight): Promise<Pnl> {
    return this.ports.signals.measured('report', scope, async () => {
      const range = await ownRangeOf(this.ports.stores, scope, query);
      const { reads, changes } = this.ports;
      const rows = await reads.rows(scope, range);
      const orders = await reads.orders(scope, range);
      const changedSince = isOver(range) ? await changes.count(scope, range, { seesExpenses }) : null;
      const { length: missingCount } = await this.checklist(scope, range, rows, sight);
      const { from, to, storeId } = query;
      return pnlOf({
        days: { from, to },
        isOneStore: storeId !== undefined,
        rows,
        orders,
        missingCount,
        changedSince,
        seesExpenses,
      });
    });
  }

  health(scope: TenantScope, query: ProfitRangeQuery, sight: ReportSight): Promise<ProfitHealthView> {
    return this.ports.signals.measured('health', scope, async () => {
      const range = await ownRangeOf(this.ports.stores, scope, query);
      const items = await this.checklist(scope, range, await this.ports.reads.rows(scope, range), sight);
      return { items, missingCount: items.length };
    });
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
