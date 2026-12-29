import type { DueExpenseView, TenantScope } from '@cod/shared';

export type DueExpense = DueExpenseView;

export interface DueExpenses {
  between(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpense[]>;
}

export const DUE_EXPENSES: unique symbol = Symbol('DueExpenses');
