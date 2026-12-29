import { requireAnyPermission } from '@cod/plugin-rbac/guard';
import { FINANCE_ROUTES as R, type MoneyMapView } from '@cod/shared';
import { Controller, Get, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { MoneyMapService } from '../../application/outlook/money-map.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { FINANCE_KEYS_OF as K, SEES_WORKING_MONEY } from '../permissions';

@Controller()
@UseFilters(FinanceRestErrorFilter)
export class OutlookController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly moneyMap: MoneyMapService,
  ) {}

  @Get(R.moneyMap)
  @requireAnyPermission(...SEES_WORKING_MONEY)
  async whereMoneyIs(@Ctx() ctx: RequestContext): Promise<MoneyMapView> {
    const { holds, seesBalances } = await this.gate.requireAny(ctx, SEES_WORKING_MONEY);
    const sight = { seesCarrierCash: holds(K.viewCarrierCash), seesBuyPrices: holds(K.viewBuyPrices), seesBalances };
    return this.desk.run(ctx, ({ scope }) => this.moneyMap.view(scope, sight, new Date()));
  }
}
