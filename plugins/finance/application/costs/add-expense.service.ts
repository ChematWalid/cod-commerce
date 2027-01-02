import { daysAfter, COST_BACKDATE_DAYS_MAX, isPerOrder, isRecurring } from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import { ExpenseStartTooOldError } from '../../domain/costs/cost-errors';
import type { NewExpense } from '../../domain/costs/expense';
import type { RequireRight } from '../../domain/costs/rights';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import type { BookDueExpenses } from './book-due-expenses.service';
import { type CostPorts, requireCostScope, requirePayingWallet } from './cost-ports';

export interface AddedExpense extends NewExpense {
  readonly amount: number;
}

export class AddExpenseService {
  constructor(
    private readonly ports: CostPorts,
    private readonly due: BookDueExpenses,
  ) {}

  add(
    caller: FinanceCaller,
    { amount, ...expense }: AddedExpense,
    request: OperationRequest,
    requireRight: RequireRight,
  ): Promise<Operation> {
    const { expenses, keys, settings, activity } = this.ports;
    const { scope, actorId } = caller;
    const { schedule, startsOn, walletId } = expense;
    return once(keys, scope, request, async () => {
      const today = todayOf(new Date());
      if (startsOn < daysAfter(today, -COST_BACKDATE_DAYS_MAX)) throw new ExpenseStartTooOldError();
      if (isPerOrder(schedule) && startsOn < today) requireRight('correct');
      await requireCostScope(this.ports, scope, expense);
      await requirePayingWallet(this.ports, scope, walletId);
      const nextDueOn = isPerOrder(schedule) ? null : startsOn;
      const id = await expenses.insert(scope, { ...expense, nextDueOn, actorId });
      await expenses.setAmount(scope, id, { amount, validFrom: startsOn, actorId });
      await this.due.book(scope, id, today);
      if (isRecurring(schedule)) await settings.forgetNoFixedCosts(scope);
      await activity.record(caller, 'expense-added', id);
      return id;
    });
  }
}
