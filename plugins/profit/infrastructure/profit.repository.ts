import { missingUnitsSql } from '@cod/plugin-inventory';
import { orderCountsSql } from '@cod/plugin-order-intake';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Channel, TransactionalConnection } from '@vendure/core';
import type { ProfitReads, ReportRange } from '../application/report-ports';
import type { OrderCounts, ReportRow } from '../domain/report-facts';
import { PARAMETERS } from './report-parameters';
import { REPORT_ROWS_SQL } from './report-rows.sql';

type StoredRow = Omit<ReportRow, 'amount'> & { readonly amount: string };

const ORDER_COUNTS_SQL = orderCountsSql(PARAMETERS);
const MISSING_UNITS_SQL = missingUnitsSql(PARAMETERS);
const NO_ORDERS: OrderCounts = { delivered: 0, cameBack: 0, confirmed: 0, placed: 0 };

@Injectable()
export class ProfitRepository implements ProfitReads {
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

  private read<Row>(
    statement: string,
    scope: TenantScope,
    { from, before, storeId = null }: Omit<ReportRange, 'storeId'> & { readonly storeId?: string | null },
  ): Promise<readonly Row[]> {
    return this.connection
      .getRepository(requestContextOf(scope), Channel)
      .query<readonly Row[]>(statement, [scope.businessId, from, before, storeId]);
  }
}
