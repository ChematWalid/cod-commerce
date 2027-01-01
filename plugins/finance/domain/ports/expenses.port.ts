import type { ExpenseAmountView, TenantScope } from '@cod/shared';
import type { DatedAmount, Expense, NewExpense, PastChangeKind } from '../costs/expense';
import type { Correction } from '../costs/correction';
import type { PagePosition, PageWindow } from '../page';
import type { WalletUses } from './wallet-uses.port';

export interface ByWhom {
  readonly actorId: number | undefined;
}

export type ExpensePatch = Partial<Pick<Expense, 'name' | 'category' | 'walletId' | 'nextDueOn' | 'endsOn'>>;

export interface PastChange extends ByWhom {
  readonly kind: PastChangeKind;
  readonly fromDay: string;
}

export interface ListedExpense extends Expense, PagePosition {
  readonly amount: number;
  readonly amounts: readonly ExpenseAmountView[];
}

export interface Expenses extends WalletUses {
  insert(tx: TenantScope, expense: NewExpense & { readonly nextDueOn: string | null } & ByWhom): Promise<string>;
  lock(tx: TenantScope, id: string): Promise<Expense | null>;
  change(tx: TenantScope, id: string, patch: ExpensePatch): Promise<void>;
  setAmount(tx: TenantScope, expenseId: string, amount: DatedAmount & ByWhom): Promise<void>;
  amountOn(tx: TenantScope, expenseId: string, day: string): Promise<number | null>;
  noteChange(tx: TenantScope, expenseId: string, change: PastChange): Promise<void>;
  latestFirst(scope: TenantScope, today: string, window: PageWindow): Promise<readonly ListedExpense[]>;
}

export interface ExpenseCharge {
  readonly expenseId: string;
  readonly dueOn: string;
  readonly amount: number;
  readonly walletId: string | null;
}

export interface BookedDays {
  readonly from?: string;
  readonly to?: string;
}

export interface ListedExpenseEntry
  extends ExpenseCharge, PagePosition, Pick<Expense, 'name' | 'category' | 'storeId' | 'productId'> {
  readonly corrections: readonly Correction[];
}

export interface ExpenseEntries {
  book(tx: TenantScope, charge: ExpenseCharge): Promise<string>;
  lastBookedOn(tx: TenantScope, expenseId: string): Promise<string | null>;
  latestFirst(scope: TenantScope, days: BookedDays, window: PageWindow): Promise<readonly ListedExpenseEntry[]>;
}
