import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  expenseChangeBodySchema,
  expensesQuerySchema,
  expenseStopBodySchema,
  type ExpensesView,
  FINANCE_ROUTES as R,
  newExpenseBodySchema,
  type PostedView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, ForbiddenError, type RequestContext } from '@vendure/core';
import { AddExpenseService } from '../../application/costs/add-expense.service';
import { ChangeExpenseService } from '../../application/costs/change-expense.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk, scopeOf } from '../finance-desk';
import { type FinanceAccess, FinanceGate } from '../finance-gate';
import { expenseIdOf, keyedRequestOf, parsed } from '../finance-request';
import { nextCursorOf, windowOf } from '../page-cursor';
import { FINANCE_KEYS_OF as K, KEYS_TO_ADD_EXPENSE, KEYS_TO_CHANGE_EXPENSE } from '../permissions';
import { postedView } from '../posted-view';
import { requireRightBy } from './cost-rights';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class ExpensesController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly lists: CostListsService,
    private readonly adding: AddExpenseService,
    private readonly changing: ChangeExpenseService,
    private readonly overdrafts: OverdraftCheck,
  ) {}

  @Get(R.expenses)
  @requirePermission(K.viewExpenses)
  async list(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<ExpensesView> {
    await this.gate.require(ctx, K.viewExpenses);
    const { wallet, dueWithin, ...page } = parsed(expensesQuerySchema, query);
    const asked = { isWithoutWallet: wallet === 'none', dueWithin };
    const { rows, next } = await this.lists.expenses(scopeOf(ctx), asked, windowOf(page));
    return { rows, nextCursor: nextCursorOf(next) };
  }

  @Post(R.expenses)
  @requirePermission(K.addExpenses)
  async add(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<PostedView> {
    await this.gate.require(ctx, K.addExpenses);
    const access = await this.gate.requireAny(ctx, [K.addExpenses, K.correctExpenses, K.viewExpenses]);
    const { input, request } = keyedRequestOf(newExpenseBodySchema, 'expense', body);
    const { storeId = null, productId = null, walletId = null, ...cost } = input;
    if (walletId !== null) await this.gate.require(ctx, K.recordEntries);
    const operation = await this.desk.run(ctx, (caller) =>
      this.adding.add(
        caller,
        { ...cost, storeId, productId, walletId },
        request,
        requireRightBy(access, KEYS_TO_ADD_EXPENSE),
      ),
    );
    return postedView(this.overdrafts, ctx, access, { operation, walletId });
  }

  @Patch(R.expense)
  @requireAnyPermission(K.editExpenses, K.correctExpenses)
  async change(@Ctx() ctx: RequestContext, @Param('id') param: string, @Body() body: unknown): Promise<PostedView> {
    const access = await this.accessToChange(ctx);
    const id = expenseIdOf(param);
    const { input, request } = keyedRequestOf(expenseChangeBodySchema, `expense:${id}`, body);
    const { amount, validFrom, ...changes } = input;
    const dated = amount === undefined || validFrom === undefined ? undefined : { amount, validFrom };
    const operation = await this.desk.run(ctx, (caller) =>
      this.changing.change(caller, { ...changes, id, dated }, request, requireRightBy(access, KEYS_TO_CHANGE_EXPENSE)),
    );
    return { id: operation.id };
  }

  @Post(R.expenseStop)
  @HttpCode(HttpStatus.OK)
  @requireAnyPermission(K.editExpenses, K.correctExpenses)
  async stop(@Ctx() ctx: RequestContext, @Param('id') param: string, @Body() body: unknown): Promise<PostedView> {
    const access = await this.accessToChange(ctx);
    const id = expenseIdOf(param);
    const { input, request } = keyedRequestOf(expenseStopBodySchema, `expense-stop:${id}`, body);
    const operation = await this.desk.run(ctx, (caller) =>
      this.changing.stop(caller, { id, endsOn: input.endsOn }, request, requireRightBy(access, KEYS_TO_CHANGE_EXPENSE)),
    );
    return { id: operation.id };
  }

  private async accessToChange(ctx: RequestContext): Promise<FinanceAccess> {
    await this.gate.require(ctx, K.viewExpenses);
    const access = await this.gate.requireAny(ctx, [K.editExpenses, K.correctExpenses, K.recordEntries]);
    if (!access.holds(K.editExpenses) && !access.holds(K.correctExpenses)) throw new ForbiddenError();
    return access;
  }
}
