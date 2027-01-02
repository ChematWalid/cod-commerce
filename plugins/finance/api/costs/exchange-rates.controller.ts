import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  exchangeRateBodySchema,
  exchangeRatesQuerySchema,
  type ExchangeRatesView,
  FINANCE_ROUTES as R,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { SetExchangeRateService } from '../../application/costs/set-exchange-rate.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K, KEYS_TO_SET_RATE } from '../permissions';
import { requireRightBy } from './cost-rights';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class ExchangeRatesController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly lists: CostListsService,
    private readonly rates: SetExchangeRateService,
  ) {}

  @Get(R.exchangeRates)
  @requirePermission(K.viewAdSpend)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ExchangeRatesView> {
    await this.gate.require(ctx, K.viewAdSpend);
    const { rows, next } = await this.lists.rates(scopeOf(ctx), windowOf(parsed(exchangeRatesQuerySchema, query)));
    return { rows, nextCursor: nextCursorOf(next) };
  }

  @Post(R.exchangeRates)
  @requireAnyPermission(K.editRates, K.correctRates)
  async set(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<PostedView> {
    await this.gate.require(ctx, K.viewAdSpend);
    const access = await this.gate.requireAny(ctx, [K.editRates, K.correctRates]);
    const { input, request } = keyedRequestOf(exchangeRateBodySchema, 'exchange-rate', body);
    const requireRight = requireRightBy(access, KEYS_TO_SET_RATE);
    const { id } = await this.desk.run(ctx, (caller) => this.rates.set(caller, input, request, requireRight));
    return { id };
  }
}
