import type { DueExpenseView, TenantScope } from '@cod/shared';

export interface ComingExpenses {
  readonly due: readonly DueExpenseView[];
  readonly withoutWallet: bigint;
}

export interface DueExpenses {
  between(scope: TenantScope, firstDay: string, lastDay: string): Promise<ComingExpenses>;
}

export const DUE_EXPENSES: unique symbol = Symbol('DueExpenses');
