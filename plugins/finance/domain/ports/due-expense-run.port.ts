import type { Schedule, TenantScope } from '@cod/shared';

export interface DueExpense {
  readonly id: string;
  readonly businessId: string;
  readonly schedule: Schedule;
}

export interface DueExpensePages {
  after(id: string, today: string): Promise<readonly DueExpense[]>;
}

export interface BusinessTransactions {
  run<T>(businessId: string, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}

export interface ActiveBusinesses {
  isActive(tx: TenantScope): Promise<boolean>;
}

export interface BookedExpense {
  readonly expenseId: string;
  readonly schedule: Schedule;
  readonly days: number;
}

export interface ExpenseSignals {
  booked(tx: TenantScope, expense: BookedExpense): Promise<void>;
  failed(expense: DueExpense, error: unknown): void;
  traced<T>(run: () => Promise<T>): Promise<T>;
}
