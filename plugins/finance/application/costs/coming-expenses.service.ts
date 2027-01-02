import { daysAfter, type DueExpenseView, dueDaysOf, monthOf, type TenantScope } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import type { Expense } from '../../domain/costs/expense';
import { monthEndsBetween, salariesLeft } from '../../domain/costs/salaries';
import type { BaseSalaries } from '../../domain/ports/base-salaries.port';
import type { ComingExpenses, DueExpenses } from '../../domain/ports/due-expenses.port';
import type { ExpenseDue, ExpenseEntries, Expenses } from '../../domain/ports/expenses.port';

export interface ComingExpensePorts {
  readonly expenses: Pick<Expenses, 'dueBy' | 'amountsOn'>;
  readonly entries: Pick<ExpenseEntries, 'salariesBooked'>;
  readonly salaries: BaseSalaries;
}

const daysStillDue = ({ id, schedule, startsOn, nextDueOn, endsOn }: Expense, lastDay: string): ExpenseDue[] => {
  if (nextDueOn === null) return [];
  const until = endsOn !== null && endsOn < lastDay ? endsOn : lastDay;
  return dueDaysOf(schedule, startsOn, daysAfter(nextDueOn, -1), until).map((dueOn) => ({ expenseId: id, dueOn }));
};

interface ComingCost {
  readonly isFromWallet: boolean;
  readonly view: DueExpenseView;
}

export class ComingExpensesService implements DueExpenses {
  constructor(private readonly ports: ComingExpensePorts) {}

  async between(scope: TenantScope, firstDay: string, lastDay: string): Promise<ComingExpenses> {
    const costs = await this.costs(scope, firstDay, lastDay);
    const fromWallets = costs.filter(({ isFromWallet }) => isFromWallet).map(({ view }) => view);
    const due = [...fromWallets, ...(await this.salaries(scope, firstDay, lastDay))];
    return {
      due: due.sort((one, other) => one.dueOn.localeCompare(other.dueOn)),
      withoutWallet: costs
        .filter(({ isFromWallet }) => !isFromWallet)
        .reduce((sum, { view }) => sum + BigInt(view.amount), NO_MONEY),
    };
  }

  private async costs(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly ComingCost[]> {
    const expenses = new Map((await this.ports.expenses.dueBy(scope, lastDay)).map((one) => [one.id, one]));
    const days = [...expenses.values()].flatMap((expense) => daysStillDue(expense, lastDay));
    return (await this.ports.expenses.amountsOn(scope, days)).flatMap(({ expenseId, dueOn, amount }) => {
      const expense = expenses.get(expenseId);
      if (expense === undefined) return [];
      const { name, category, walletId } = expense;
      const view = { name, category, dueOn: dueOn < firstDay ? firstDay : dueOn, amount };
      return [{ isFromWallet: walletId !== null, view }];
    });
  }

  private async salaries(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpenseView[]> {
    const [endOfThisMonth, ...laterEnds] = monthEndsBetween(firstDay, lastDay);
    if (endOfThisMonth === undefined) return [];
    const salaries = await this.ports.salaries.ofActive(scope);
    const paid = await this.ports.entries.salariesBooked(scope, monthOf(firstDay).first, endOfThisMonth);
    const inFull = salariesLeft(salaries, new Map());
    return [
      { dueOn: endOfThisMonth, amount: salariesLeft(salaries, paid) },
      ...laterEnds.map((dueOn) => ({ dueOn, amount: inFull })),
    ].flatMap(({ dueOn, amount }) => (amount === 0 ? [] : [{ name: null, category: 'salaries', dueOn, amount }]));
  }
}
