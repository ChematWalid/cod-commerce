import { FinanceDesk, FinanceGate, FinanceRestErrorFilter, parsed } from '@cod/plugin-finance/desk';
import { requirePermission } from '@cod/plugin-rbac/guard';
import { type Pnl, PROFIT_ROUTES as R, type ProfitHealthView, profitRangeQuerySchema } from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { ProfitReportService } from '../application/profit-report.service';
import type { ReportSight } from '../application/report-ports';
import { PROFIT_KEYS as K } from './permissions';

@Controller()
@UseFilters(FinanceRestErrorFilter)
export class ProfitController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly reports: ProfitReportService,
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

  private async sightOf(ctx: RequestContext): Promise<ReportSight> {
    await this.gate.require(ctx, K.viewProfit);
    const { holds } = await this.gate.requireAny(ctx, [K.viewProfit, K.viewExpenses, K.viewRefunds]);
    return { seesCategories: holds(K.viewExpenses), seesRefunds: holds(K.viewRefunds) };
  }
}
