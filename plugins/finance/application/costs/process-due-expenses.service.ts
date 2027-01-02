import { todayOf } from '../../domain/costs/business-day';
import { ExpensesNotBookedError } from '../../domain/costs/cost-errors';
import type {
  ActiveBusinesses,
  BusinessTransactions,
  DueExpense,
  DueExpensePages,
  ExpenseSignals,
} from '../../domain/ports/due-expense-run.port';
import type { BookDueExpenses } from './book-due-expenses.service';

const BEFORE_EVERY_ID = '0';

export interface DueExpenseRunPorts {
  readonly pages: DueExpensePages;
  readonly transactions: BusinessTransactions;
  readonly businesses: ActiveBusinesses;
  readonly due: Pick<BookDueExpenses, 'book'>;
  readonly signals: Pick<ExpenseSignals, 'failed' | 'traced'>;
}

export class ProcessDueExpensesService {
  constructor(private readonly ports: DueExpenseRunPorts) {}

  run(now: Date): Promise<{ readonly days: number }> {
    return this.ports.signals.traced(() => this.bookAll(now));
  }

  private async bookAll(now: Date): Promise<{ readonly days: number }> {
    const today = todayOf(now);
    let days = 0;
    let failed = 0;
    for await (const expense of this.dueBy(today)) {
      try {
        days += await this.book(expense, today);
      } catch (error: unknown) {
        failed += 1;
        this.ports.signals.failed(expense, error);
      }
    }
    if (failed > 0) throw new ExpensesNotBookedError(failed);
    return { days };
  }

  private book({ id, businessId }: DueExpense, today: string): Promise<number> {
    const { transactions, businesses, due } = this.ports;
    return transactions.run(businessId, async (tx) => ((await businesses.isActive(tx)) ? due.book(tx, id, today) : 0));
  }

  private async *dueBy(today: string): AsyncGenerator<DueExpense> {
    let page = await this.ports.pages.after(BEFORE_EVERY_ID, today);
    for (let last = page.at(-1); last !== undefined; last = page.at(-1)) {
      yield* page;
      page = await this.ports.pages.after(last.id, today);
    }
  }
}
