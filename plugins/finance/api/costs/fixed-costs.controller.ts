import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { FINANCE_ROUTES as R, fixedCostsBodySchema, type FixedCostsView } from '@cod/shared';
import { Body, Controller, Put, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { FixedCostsService } from '../../application/costs/fixed-costs.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { parsed } from '../finance-request';
import { FINANCE_KEYS_OF as K } from '../permissions';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class FixedCostsController {
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly fixedCosts: FixedCostsService,
  ) {}

  @Put(R.fixedCosts)
  @requirePermission(K.addExpenses)
  async tell(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<FixedCostsView> {
    await this.gate.require(ctx, K.addExpenses);
    const answer = parsed(fixedCostsBodySchema, body);
    await this.desk.run(ctx, (caller) => this.fixedCosts.tell(caller, answer));
    return answer;
  }
}
