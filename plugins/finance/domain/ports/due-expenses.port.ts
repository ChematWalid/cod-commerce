import type { DueExpenseView, TenantScope } from '@cod/shared';

export interface DueExpenses {
  between(scope: TenantScope, firstDay: string, lastDay: string): Promise<readonly DueExpenseView[]>;
}

export const DUE_EXPENSES: unique symbol = Symbol('DueExpenses');
