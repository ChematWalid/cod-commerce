import { daysAfter, dueDaysOf, nextDueDayOf, PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { nowOrStartOf } from '../../domain/costs/business-day';
import { ExpenseNotFoundError } from '../../domain/costs/cost-errors';
import { dueUntil, type Expense } from '../../domain/costs/expense';
import type { DueAmount } from '../../domain/ports/expenses.port';
import type { CostPorts } from './cost-ports';

export class BookDueExpenses {
  constructor(private readonly ports: Pick<CostPorts, 'expenses' | 'entries' | 'ledger' | 'signals'>) {}

  async book(tx: TenantScope, expenseId: string, today: string): Promise<number> {
    const { expenses, signals } = this.ports;
    const expense = await expenses.lock(tx, expenseId);
    if (expense === null) throw new ExpenseNotFoundError();
    const { schedule, startsOn, nextDueOn, endsOn } = expense;
    if (nextDueOn === null) return 0;
    const lastDay = endsOn !== null && endsOn < today ? endsOn : today;
    const days = dueDaysOf(schedule, startsOn, daysAfter(nextDueOn, -1), lastDay);
    const lastBooked = days.at(-1);
    if (lastBooked === undefined) return 0;
    const dues = await expenses.amountsOn(
      tx,
      days.map((dueOn) => ({ expenseId, dueOn })),
    );
    for (const due of dues) await this.charge(tx, expense, due);
    await expenses.change(tx, expenseId, { nextDueOn: dueUntil(nextDueDayOf(schedule, startsOn, lastBooked), endsOn) });
    await signals.booked(tx, { expenseId, schedule, days: days.length });
    return days.length;
  }

  private async charge(tx: TenantScope, { walletId, storeId }: Expense, due: DueAmount): Promise<void> {
    const { entries, ledger } = this.ports;
    const groupId = await entries.book(tx, { ...due, walletId });
    if (walletId === null) return;
    await ledger.postToOpenWallet(tx, {
      ...{ walletId, type: 'expense', amount: -due.amount, currency: PLATFORM_CURRENCY_CODE, groupId },
      ...{ occurredAt: nowOrStartOf(due.dueOn, new Date()), storeId: storeId ?? undefined },
    });
  }
}
