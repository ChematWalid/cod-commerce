import { pageOf } from '@cod/plugin-finance';
import { missingUnitsSql } from '@cod/plugin-inventory';
import { orderCountsSql } from '@cod/plugin-order-intake';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Channel, TransactionalConnection } from '@vendure/core';
import type {
  ChangeReads,
  ChangeSight,
  ChangeWindow,
  ProfitReads,
  ReportRange,
  ToldChanges,
} from '../application/report-ports';
import type { ViewReads } from '../application/view-ports';
import type { OrderCounts, ReportRow } from '../domain/report-facts';
import type { ToldChange } from '../domain/told-change';
import type { ViewFigures } from '../domain/view-figures';
import { PRODUCT_FIGURES_SQL } from './product-figures.sql';
import { AD_FIGURES_SQL, WILAYA_FIGURES_SQL } from './product-part-figures.sql';
import { CHANGE_COUNT_SQL, NEWEST_CHANGES_SQL } from './profit-changes.sql';
import { PARAMETERS } from './report-parameters';
import { REPORT_ROWS_SQL } from './report-rows.sql';

type StoredRow = Omit<ReportRow, 'amount'> & { readonly amount: string };
type StoredFigures = Omit<ViewFigures, 'profit' | 'collected' | 'adCost'> &
  Readonly<Record<'profit' | 'collected', string>> & { readonly adCost: string | null };

const ORDER_COUNTS_SQL = orderCountsSql(PARAMETERS);
const MISSING_UNITS_SQL = missingUnitsSql(PARAMETERS);
const NO_ORDERS: OrderCounts = { delivered: 0, cameBack: 0, confirmed: 0, placed: 0 };

@Injectable()
export class ProfitRepository implements ProfitReads, ChangeReads, ViewReads {
  constructor(private readonly connection: TransactionalConnection) {}

  async rows(scope: TenantScope, range: ReportRange): Promise<readonly ReportRow[]> {
    const rows = await this.read<StoredRow>(REPORT_ROWS_SQL, scope, range);
    return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
  }

  async orders(scope: TenantScope, range: ReportRange): Promise<OrderCounts> {
    const [counts = NO_ORDERS] = await this.read<OrderCounts>(ORDER_COUNTS_SQL, scope, range);
    return counts;
  }

  async missingUnits(scope: TenantScope, range: ReportRange): Promise<number> {
    const [missing] = await this.read<{ readonly units: number }>(MISSING_UNITS_SQL, scope, range);
    return missing?.units ?? 0;
  }

  async count(scope: TenantScope, range: ReportRange, { seesExpenses }: ChangeSight): Promise<number> {
    const [told] = await this.read<{ readonly changes: number }>(CHANGE_COUNT_SQL, scope, range, [seesExpenses]);
    return told?.changes ?? 0;
  }

  async newestFirst(
    scope: TenantScope,
    range: ReportRange,
    window: ChangeWindow,
    { seesExpenses }: ChangeSight,
  ): Promise<ToldChanges> {
    const { after, limit } = window;
    const page = [seesExpenses, after?.occurredAt ?? null, after?.id ?? null, limit + 1];
    return pageOf(await this.read<ToldChange>(NEWEST_CHANGES_SQL, scope, range, page), limit);
  }

  ofProducts(scope: TenantScope, range: ReportRange, isSpread: boolean): Promise<readonly ViewFigures[]> {
    return this.figures(PRODUCT_FIGURES_SQL, scope, range, isSpread);
  }

  ofWilayas(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]> {
    return this.figures(WILAYA_FIGURES_SQL, scope, range, productId);
  }

  ofAds(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]> {
    return this.figures(AD_FIGURES_SQL, scope, range, productId);
  }

  private async figures(
    statement: string,
    scope: TenantScope,
    range: ReportRange,
    only: string | boolean,
  ): Promise<readonly ViewFigures[]> {
    const rows = await this.read<StoredFigures>(statement, scope, range, [only]);
    return rows.map(({ profit, collected, adCost, ...row }) => ({
      ...{ ...row, profit: Number(profit), collected: Number(collected) },
      adCost: adCost === null ? null : Number(adCost),
    }));
  }

  private read<Row>(
    statement: string,
    scope: TenantScope,
    { from, before, storeId }: ReportRange,
    page: readonly unknown[] = [],
  ): Promise<readonly Row[]> {
    return this.connection
      .getRepository(requestContextOf(scope), Channel)
      .query<readonly Row[]>(statement, [scope.businessId, from, before, storeId ?? null, ...page]);
  }
}
