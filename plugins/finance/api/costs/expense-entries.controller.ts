import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  bookedCorrectionBodySchema,
  bookedDaysQuerySchema,
  type ExpenseEntriesView,
  FINANCE_ROUTES as R,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, Inject, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CorrectBookedAmountService, EXPENSE_CORRECTIONS } from '../../application/costs/correct-booked-amount.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { expenseEntryIdOf, keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K } from '../permissions';
import { postedView } from '../posted-view';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class ExpenseEntriesController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly lists: CostListsService,
    @Inject(EXPENSE_CORRECTIONS) private readonly corrections: CorrectBookedAmountService,
    private readonly overdrafts: OverdraftCheck,
  ) {}

  @Get(R.expenseEntries)
  @requirePermission(K.viewExpenses)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ExpenseEntriesView> {
    await this.gate.require(ctx, K.viewExpenses);
    const { from, to, ...page } = parsed(bookedDaysQuerySchema, query);
    const { rows, next } = await this.lists.entries(scopeOf(ctx), { from, to }, windowOf(page));
    return { rows, nextCursor: nextCursorOf(next) };
  }

  @Post(R.expenseCorrection)
  @requirePermission(K.correctExpenses)
  async correct(@Ctx() ctx: RequestContext, @Param('id') param: string, @Body() body: unknown): Promise<PostedView> {
    const access = await this.gate.require(ctx, K.correctExpenses, K.viewExpenses);
    const id = expenseEntryIdOf(param);
    const { input, request } = keyedRequestOf(bookedCorrectionBodySchema, `expense-entry:${id}`, body);
    const corrected = await this.desk.run(ctx, (caller) => this.corrections.correct(caller, id, input, request));
    return postedView(this.overdrafts, ctx, access, corrected);
  }
}
