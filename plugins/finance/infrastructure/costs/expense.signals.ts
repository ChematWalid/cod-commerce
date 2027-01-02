import { describeFailure, quietly, type Schedule, SCHEDULES, isPerOrder, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import {
  EXPENSES_BOOK_DUE_SPAN,
  FINANCE_FAILURE_MAX_LENGTH,
  FINANCE_METER_NAME,
  FINANCE_METRICS,
} from '../../domain/constants';
import type { BookedExpense, DueExpense, ExpenseSignals } from '../../domain/ports/due-expense-run.port';
import { inFinanceSpan } from '../finance-span';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';

class ExpenseBookedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly expense: BookedExpense,
  ) {
    super();
  }
}

@Injectable()
export class OtelExpenseSignals implements ExpenseSignals, OnApplicationBootstrap {
  private expenses: Counter | undefined;

  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    for (const schedule of SCHEDULES.filter((one) => !isPerOrder(one))) this.count(schedule, 'failed', 0);
    this.events.ofType(ExpenseBookedEvent).subscribe(({ businessId, expense }) => {
      this.count(expense.schedule, 'booked', expense.days);
      Logger.info(JSON.stringify({ event: 'finance.expense.booked', businessId, ...expense }), LOG_CONTEXT);
    });
  }

  async booked(tx: TenantScope, expense: BookedExpense): Promise<void> {
    await this.events.publish(new ExpenseBookedEvent(contextOf(tx), tx.businessId, expense));
  }

  failed({ id: expenseId, businessId, schedule }: DueExpense, error: unknown): void {
    this.count(schedule, 'failed', 1);
    const failure = describeFailure(error, FINANCE_FAILURE_MAX_LENGTH);
    Logger.error(
      JSON.stringify({ event: 'finance.expense.failed', businessId, expenseId, schedule, failure }),
      LOG_CONTEXT,
    );
  }

  traced<T>(run: () => Promise<T>): Promise<T> {
    return inFinanceSpan(EXPENSES_BOOK_DUE_SPAN, run);
  }

  private count(schedule: Schedule, outcome: 'booked' | 'failed', times: number): void {
    quietly(() => {
      this.expenses ??= metrics.getMeter(FINANCE_METER_NAME).createCounter(FINANCE_METRICS.expensesBooked, {
        description: 'Days of costs booked, and costs that could not be, by schedule',
      });
      this.expenses.add(times, { schedule, outcome });
    });
  }
}
