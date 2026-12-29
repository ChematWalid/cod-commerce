import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { FINANCE_ROUTES as R, financeSettingsBodySchema, type FinanceSettingsView } from '@cod/shared';
import { Body, Controller, Get, Put, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { FinanceSettingsService } from '../application/finance-settings.service';
import { FinanceRestErrorFilter } from './error-mapping';
import { FinanceDesk, scopeOf } from './finance-desk';
import { FinanceGate } from './finance-gate';
import { keyedRequestOf } from './finance-request';
import { FINANCE_KEYS_OF as K } from './permissions';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class FinanceSettingsController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly settings: FinanceSettingsService,
  ) {}

  @Get(R.settings)
  @requirePermission(K.viewCarrierCash)
  async view(@Ctx() ctx: RequestContext): Promise<FinanceSettingsView> {
    await this.gate.require(ctx, K.viewCarrierCash);
    return this.settings.view(scopeOf(ctx));
  }

  @Put(R.settings)
  @requirePermission(K.editSettings)
  async change(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<FinanceSettingsView> {
    await this.gate.require(ctx, K.editSettings, K.viewCarrierCash);
    const { input, request } = keyedRequestOf(financeSettingsBodySchema, 'settings', body);
    return this.desk.run(ctx, async (caller) => {
      await this.settings.change(caller, input, request);
      return this.settings.view(caller.scope);
    });
  }
}
