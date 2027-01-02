import { pageOf } from '@cod/plugin-finance';
import { missingUnitsSql } from '@cod/plugin-inventory';
import { orderCountsSql } from '@cod/plugin-order-intake';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Channel, TransactionalConnection } from '@vendure/core';
import type { ChangeReads, ChangeWindow, ProfitReads, ReportRange, ToldChanges } from '../application/report-ports';
import type { OrderCounts, ReportRow } from '../domain/report-facts';
import type { ToldChange } from '../domain/told-change';
import { CHANGE_COUNT_SQL, NEWEST_CHANGES_SQL } from './profit-changes.sql';
import { PARAMETERS } from './report-parameters';
import { REPORT_ROWS_SQL } from './report-rows.sql';

type StoredRow = Omit<ReportRow, 'amount'> & { readonly amount: string };

const ORDER_COUNTS_SQL = orderCountsSql(PARAMETERS);
const MISSING_UNITS_SQL = missingUnitsSql(PARAMETERS);
const NO_ORDERS: OrderCounts = { delivered: 0, cameBack: 0, confirmed: 0, placed: 0 };

@Injectable()
export class ProfitRepository implements ProfitReads, ChangeReads {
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

  async count(scope: TenantScope, range: ReportRange): Promise<number> {
    const [told] = await this.read<{ readonly changes: number }>(CHANGE_COUNT_SQL, scope, range);
    return told?.changes ?? 0;
  }

  async newestFirst(scope: TenantScope, range: ReportRange, { after, limit }: ChangeWindow): Promise<ToldChanges> {
    const page = [after?.occurredAt ?? null, after?.id ?? null, limit + 1];
    return pageOf(await this.read<ToldChange>(NEWEST_CHANGES_SQL, scope, range, page), limit);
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
