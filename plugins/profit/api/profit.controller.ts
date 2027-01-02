import {
  FinanceDesk,
  FinanceGate,
  FinanceRestErrorFilter,
  memberOf,
  nextCursorOf,
  parsed,
  windowOf,
} from '@cod/plugin-finance/desk';
import { MemberThrottle, RateLimitedFilter } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  type Pnl,
  PROFIT_ROUTES as R,
  profitChangesQuerySchema,
  type ProfitChangesView,
  type ProfitHealthView,
  profitRangeQuerySchema,
} from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ProfitChangesService } from '../application/profit-changes.service';
import { ProfitReportService } from '../application/profit-report.service';
import type { ReportSight } from '../application/report-ports';
import { PROFIT_KEYS as K } from './permissions';

@Controller()
@UseFilters(FinanceRestErrorFilter, RateLimitedFilter)
export class ProfitController {
  // eslint-disable-next-line max-params -- wiring: one argument per injected service
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly throttle: MemberThrottle,
    private readonly reports: ProfitReportService,
    private readonly changes: ProfitChangesService,
  ) {}

  @Get(R.report)
  @requirePermission(K.viewProfit)
  async report(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<Pnl> {
    const sight = await this.sightOf(ctx);
    const asked = parsed(profitRangeQuerySchema, query);
    return this.desk.read(ctx, (scope) => this.reports.report(scope, asked, sight));
  }

  @Get(R.health)
  @requirePermission(K.viewProfit)
  async health(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ProfitHealthView> {
    const sight = await this.sightOf(ctx);
    const asked = parsed(profitRangeQuerySchema, query);
    return this.desk.read(ctx, (scope) => this.reports.health(scope, asked, sight));
  }

  @Get(R.changes)
  @requirePermission(K.viewProfit)
  async changed(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ProfitChangesView> {
    const sight = await this.sightOf(ctx);
    const { cursor, limit, ...asked } = parsed(profitChangesQuerySchema, query);
    const window = windowOf({ cursor, limit });
    const { rows, next } = await this.desk.read(ctx, (scope) => this.changes.list(scope, asked, window, sight));
    return { rows, nextCursor: nextCursorOf(next) };
  }

  private async sightOf(ctx: RequestContext): Promise<ReportSight> {
    const { holds } = await this.gate.requireAsking(ctx, [K.viewProfit], [K.viewExpenses, K.viewRefunds]);
    await this.throttle.spend('finance-profit-actor', memberOf(ctx));
    return { seesExpenses: holds(K.viewExpenses), seesRefunds: holds(K.viewRefunds) };
  }
}
