import type { ExpenseAmountView, TenantScope } from '@cod/shared';
import type { DatedAmount, Expense, NewExpense, PastChangeKind } from '../costs/expense';
import type { Correction } from '../costs/correction';
import type { PagePosition, PageWindow } from '../page';
import type { ExpenseNames } from './expense-names.port';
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

export interface ExpenseDue {
  readonly expenseId: string;
  readonly dueOn: string;
}

export interface DueAmount extends ExpenseDue {
  readonly amount: number;
}

export interface ListedExpenses {
  readonly today: string;
  readonly isWithoutWallet: boolean;
  readonly dueBy?: string;
}

export interface Expenses extends WalletUses, Pick<ExpenseNames, 'namesOf'> {
  insert(tx: TenantScope, expense: NewExpense & { readonly nextDueOn: string | null } & ByWhom): Promise<string>;
  lock(tx: TenantScope, id: string): Promise<Expense | null>;
  change(tx: TenantScope, id: string, patch: ExpensePatch): Promise<void>;
  setAmount(tx: TenantScope, expenseId: string, amount: DatedAmount & ByWhom): Promise<void>;
  dueBy(scope: TenantScope, day: string): Promise<readonly Expense[]>;
  amountsOn(scope: TenantScope, dues: readonly ExpenseDue[]): Promise<readonly DueAmount[]>;
  noteChange(tx: TenantScope, expenseId: string, change: PastChange): Promise<void>;
  latestFirst(scope: TenantScope, listed: ListedExpenses, window: PageWindow): Promise<readonly ListedExpense[]>;
}

export interface ExpenseCharge extends DueAmount {
  readonly walletId: string | null;
}

export interface BookedDays {
  readonly from?: string;
  readonly to?: string;
}

export interface BookedFilter extends BookedDays {
  readonly expenseId?: string;
}

export interface ListedExpenseEntry
  extends ExpenseCharge, PagePosition, Pick<Expense, 'name' | 'category' | 'storeId' | 'productId'> {
  readonly actorId: string | null;
  readonly corrections: readonly Correction[];
}

export interface ExpenseEntries {
  book(tx: TenantScope, charge: ExpenseCharge): Promise<string>;
  salariesBooked(scope: TenantScope, first: string, last: string): Promise<ReadonlyMap<string, number>>;
  lastBookedOn(tx: TenantScope, expenseId: string): Promise<string | null>;
  latestFirst(scope: TenantScope, filter: BookedFilter, window: PageWindow): Promise<readonly ListedExpenseEntry[]>;
}
