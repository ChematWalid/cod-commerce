import { type ExpenseCategory, isPerOrder } from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import { ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import {
  type DatedAmount,
  dueUntil,
  endingOf,
  type Expense,
  requireStillDue,
  rightForAmount,
  rightForCategory,
} from '../../domain/costs/expense';
import type { ChangeRight, RequireRight } from '../../domain/costs/rights';
import { FinanceInputInvalidError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type CostPorts, requirePayingWallet } from './cost-ports';

export interface ExpenseChanges {
  readonly id: string;
  readonly name?: string;
  readonly category?: ExpenseCategory;
  readonly walletId?: string | null;
  readonly dated?: DatedAmount;
}

export interface ExpenseStop {
  readonly id: string;
  readonly endsOn: string;
}

interface Changing {
  readonly caller: FinanceCaller;
  readonly expense: Expense;
  readonly today: string;
  readonly requireRight: RequireRight<ChangeRight>;
}

export class ChangeExpenseService {
  constructor(private readonly ports: CostPorts) {}

  change(
    caller: FinanceCaller,
    { id, name, category, walletId, dated }: ExpenseChanges,
    request: OperationRequest,
    requireRight: RequireRight<ChangeRight>,
  ): Promise<Operation> {
    return once(this.ports.keys, caller.scope, request, async () => {
      const changing = await this.locked(caller, id, requireRight);
      if (name !== undefined) await this.rename(changing, name);
      if (category !== undefined) await this.recategorise(changing, category);
      if (dated !== undefined) await this.setAmount(changing, dated);
      if (walletId !== undefined) await this.moveToWallet(changing, walletId);
      await this.ports.activity.record(caller, 'expense-changed', id);
      return id;
    });
  }

  stop(
    caller: FinanceCaller,
    { id, endsOn: lastDay }: ExpenseStop,
    request: OperationRequest,
    requireRight: RequireRight<ChangeRight>,
  ): Promise<Operation> {
    const { expenses, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const { expense, today } = await this.locked(caller, id, requireRight);
      const { endsOn, pastChangedFrom } = endingOf(expense, lastDay, today);
      requireRight(pastChangedFrom === null ? 'edit' : 'correct');
      if (expense.walletId !== null) requireRight('pay');
      await expenses.change(scope, id, { endsOn, nextDueOn: dueUntil(expense.nextDueOn, endsOn) });
      if (pastChangedFrom !== null) {
        await expenses.noteChange(scope, id, { kind: 'ended-in-past', fromDay: pastChangedFrom, actorId });
      }
      await activity.record(caller, 'expense-stopped', id);
      return id;
    });
  }

  private async locked(caller: FinanceCaller, id: string, requireRight: RequireRight<ChangeRight>): Promise<Changing> {
    const expense = await this.ports.expenses.lock(caller.scope, id);
    if (expense === null) throw new ExpenseNotFoundError();
    return { caller, expense, today: todayOf(new Date()), requireRight };
  }

  private async rename({ caller, expense, requireRight }: Changing, name: string): Promise<void> {
    requireRight('edit');
    await this.ports.expenses.change(caller.scope, expense.id, { name });
  }

  private async recategorise(changing: Changing, category: ExpenseCategory): Promise<void> {
    const { caller, expense, today, requireRight } = changing;
    const { expenses, entries } = this.ports;
    const { scope, actorId } = caller;
    const right = rightForCategory(expense, { today, lastBookedOn: await entries.lastBookedOn(scope, expense.id) });
    requireRight(right);
    if (category === expense.category) return;
    await expenses.change(scope, expense.id, { category });
    if (right === 'edit') return;
    await expenses.noteChange(scope, expense.id, { kind: 'category', fromDay: expense.startsOn, actorId });
  }

  private async setAmount({ caller, expense, today, requireRight }: Changing, dated: DatedAmount): Promise<void> {
    const { expenses, entries } = this.ports;
    const { scope, actorId } = caller;
    requireStillDue(expense);
    const lastBookedOn = await entries.lastBookedOn(scope, expense.id);
    requireRight(rightForAmount(expense, dated.validFrom, { today, lastBookedOn }));
    if (expense.walletId !== null) requireRight('pay');
    await expenses.setAmount(scope, expense.id, { ...dated, actorId });
  }

  private async moveToWallet({ caller, expense, requireRight }: Changing, walletId: string | null): Promise<void> {
    requireRight('edit');
    if (expense.walletId !== null || walletId !== null) requireRight('pay');
    requireStillDue(expense);
    if (walletId !== null && isPerOrder(expense.schedule)) throw new FinanceInputInvalidError();
    await requirePayingWallet(this.ports, caller.scope, walletId);
    await this.ports.expenses.change(caller.scope, expense.id, { walletId });
  }
}
