import { RateLimitedError } from '@cod/plugin-rate-limit';
import { requestContextOf } from '@cod/plugin-tenancy';
import { findWrappedError, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Channel, TransactionalConnection } from '@vendure/core';
import type { ProfitView, ReportRuns } from '../application/report-ports';
import { PROFIT_BUSY_RETRY_S, PROFIT_RUNS_PER_BUSINESS, PROFIT_STATEMENT_MAX_MS } from '../domain/constants';
import { ProfitRangeTooLargeError } from '../domain/errors';
import { OtelProfitSignals } from './profit.signals';

const TAKE_PLACE_SQL = `SELECT place FROM generate_series(1, $2::int) place
  WHERE pg_try_advisory_xact_lock(hashtextextended('profit:' || $1, place)) LIMIT 1`;
const LIMIT_TIME_SQL = "SELECT set_config('statement_timeout', $1, true)";
const QUERY_CANCELED = '57014';

const wasCanceled = (error: unknown): boolean =>
  findWrappedError(error, ({ code }) => code === QUERY_CANCELED) !== undefined;

@Injectable()
export class ProfitRuns implements ReportRuns {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly signals: OtelProfitSignals,
  ) {}

  run<T>(view: ProfitView, scope: TenantScope, work: () => Promise<T>): Promise<T> {
    return this.signals.measured(view, scope, async () => {
      const places = await this.query(scope, TAKE_PLACE_SQL, [scope.businessId, PROFIT_RUNS_PER_BUSINESS]);
      if (places.length === 0) throw new RateLimitedError(PROFIT_BUSY_RETRY_S);
      await this.query(scope, LIMIT_TIME_SQL, [String(PROFIT_STATEMENT_MAX_MS)]);
      try {
        return await work();
      } catch (error: unknown) {
        throw wasCanceled(error) ? new ProfitRangeTooLargeError() : error;
      }
    });
  }

  private query(scope: TenantScope, statement: string, parameters: readonly unknown[]): Promise<readonly unknown[]> {
    return this.connection
      .getRepository(requestContextOf(scope), Channel)
      .query<readonly unknown[]>(statement, [...parameters]);
  }
}
