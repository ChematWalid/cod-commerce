import { daysAfter, dueDaysOf, nextDueDayOf, PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { nowOrStartOf } from '../../domain/costs/business-day';
import { ExpenseAmountMissingError, ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import { dueUntil, type Expense } from '../../domain/costs/expense';
import type { CostPorts } from './cost-ports';

export class BookDueExpenses {
  constructor(private readonly ports: Pick<CostPorts, 'expenses' | 'entries' | 'ledger'>) {}

  async book(tx: TenantScope, expenseId: string, today: string): Promise<number> {
    const { expenses } = this.ports;
    const expense = await expenses.lock(tx, expenseId);
    if (expense === null) throw new ExpenseNotFoundError();
    const { schedule, startsOn, nextDueOn, endsOn } = expense;
    if (nextDueOn === null) return 0;
    const lastDay = endsOn !== null && endsOn < today ? endsOn : today;
    const days = dueDaysOf(schedule, startsOn, daysAfter(nextDueOn, -1), lastDay);
    const lastBooked = days.at(-1);
    if (lastBooked === undefined) return 0;
    for (const day of days) await this.bookDay(tx, expense, day);
    await expenses.change(tx, expenseId, { nextDueOn: dueUntil(nextDueDayOf(schedule, startsOn, lastBooked), endsOn) });
    return days.length;
  }

  private async bookDay(tx: TenantScope, { id, walletId, storeId }: Expense, dueOn: string): Promise<void> {
    const { expenses, entries, ledger } = this.ports;
    const amount = await expenses.amountOn(tx, id, dueOn);
    if (amount === null) throw new ExpenseAmountMissingError();
    const groupId = await entries.book(tx, { expenseId: id, dueOn, amount, walletId });
    if (walletId === null) return;
    await ledger.postToOpenWallet(tx, {
      ...{ walletId, type: 'expense', amount: -amount, currency: PLATFORM_CURRENCY_CODE, groupId },
      ...{ occurredAt: nowOrStartOf(dueOn, new Date()), storeId: storeId ?? undefined },
    });
  }
}
