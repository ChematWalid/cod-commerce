import { requireAnyPermission, requirePermission } from '@cod/plugin-rbac/guard';
import { FINANCE_ROUTES as R, type MoneyMapView, outlookQuerySchema, type OutlookView } from '@cod/shared';
import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { MoneyMapService } from '../../application/outlook/money-map.service';
import { OutlookService } from '../../application/outlook/outlook.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { parsed } from '../finance-request';
import { FINANCE_KEYS_OF as K, SEES_OUTLOOK, SEES_WORKING_MONEY } from '../permissions';

@Controller()
@UseFilters(FinanceRestErrorFilter)
export class OutlookController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly moneyMap: MoneyMapService,
    private readonly outlook: OutlookService,
  ) {}

  @Get(R.moneyMap)
  @requireAnyPermission(...SEES_WORKING_MONEY)
  async whereMoneyIs(@Ctx() ctx: RequestContext): Promise<MoneyMapView> {
    const { holds, seesBalances } = await this.gate.requireAny(ctx, SEES_WORKING_MONEY);
    const sight = { seesCarrierCash: holds(K.viewCarrierCash), seesBuyPrices: holds(K.viewBuyPrices), seesBalances };
    return this.desk.run(ctx, ({ scope }) => this.moneyMap.view(scope, sight, new Date()));
  }

  @Get(R.outlook)
  @requirePermission(K.viewWallets)
  async whatIsComing(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<OutlookView> {
    await this.gate.require(ctx, ...SEES_OUTLOOK);
    const { days } = parsed(outlookQuerySchema, query);
    return this.desk.run(ctx, ({ scope }) => this.outlook.view(scope, days, new Date()));
  }
}
