import { daysAfter, type DueExpenseView, dueDaysOf, monthOf, type TenantScope } from '@cod/shared';
import type { Expense } from '../../domain/costs/expense';
import { salariesLeft } from '../../domain/costs/salaries';
import type { BaseSalaries } from '../../domain/ports/base-salaries.port';
import type { DueExpenses } from '../../domain/ports/due-expenses.port';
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

export class ComingExpensesService implements DueExpenses {
  constructor(private readonly ports: ComingExpensePorts) {}

  async between(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpenseView[]> {
    const coming = [
      ...(await this.costs(scope, firstDay, lastDay)),
      ...(await this.salaries(scope, firstDay, lastDay)),
    ];
    return coming.sort((one, other) => one.dueOn.localeCompare(other.dueOn));
  }

  private async costs(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpenseView[]> {
    const expenses = new Map((await this.ports.expenses.dueBy(scope, lastDay)).map((one) => [one.id, one]));
    const days = [...expenses.values()].flatMap((expense) => daysStillDue(expense, lastDay));
    return (await this.ports.expenses.amountsOn(scope, days)).flatMap(({ expenseId, dueOn, amount }) => {
      const expense = expenses.get(expenseId);
      if (expense === undefined) return [];
      const { name, category } = expense;
      return [{ name, category, dueOn: dueOn < firstDay ? firstDay : dueOn, amount }];
    });
  }

  private async salaries(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpenseView[]> {
    const { first, last: dueOn } = monthOf(firstDay);
    if (dueOn > lastDay) return [];
    const salaries = await this.ports.salaries.ofActive(scope);
    const amount = salariesLeft(salaries, await this.ports.entries.salariesBooked(scope, first, dueOn));
    return amount === 0 ? [] : [{ name: null, category: 'salaries', dueOn, amount }];
  }
}
