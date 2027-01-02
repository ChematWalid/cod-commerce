import { z } from 'zod';
import { isCleanLine } from '../collections/fields';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { isPerOrder, type Schedule, SCHEDULES } from './due-days';
import categories from './expense-categories.json';
import { amountOrNoneSchema, amountSchema, noteSchema, once, pageFields } from './fields';
import { EXPENSE_NAME_MAX } from './limits';
import type { MemberNamesView } from './members';
import { outlookWindowSchema } from './outlook-window';

export type ExpenseCategory = keyof typeof categories;

export interface ExpenseCategoryRule {
  readonly label: { readonly ar: string; readonly en: string };
  /** Who books it; a category with one is never typed by hand. */
  readonly bookedBy?: 'team' | 'commissions';
}

const CATEGORY_RULES = categories as Readonly<Record<ExpenseCategory, ExpenseCategoryRule>>;
const CATEGORY_KEYS = Object.keys(categories) as ExpenseCategory[];

export const EXPENSE_CATEGORIES: readonly (ExpenseCategoryRule & { readonly key: ExpenseCategory })[] =
  CATEGORY_KEYS.map((key) => ({ key, ...CATEGORY_RULES[key] }));

const nameSchema = z.string().trim().min(1).max(EXPENSE_NAME_MAX).refine(isCleanLine);
const categorySchema = z
  .string()
  .refine(
    (value): value is ExpenseCategory =>
      Object.hasOwn(categories, value) && CATEGORY_RULES[value as ExpenseCategory].bookedBy === undefined,
  );

/** A cost: what for, how often and how much. A `per-order` one is worked out, so it takes no wallet. */
export const newExpenseBodySchema = z
  .strictObject({
    schedule: z.enum(SCHEDULES),
    category: categorySchema,
    name: nameSchema,
    amount: amountSchema,
    startsOn: z.iso.date(),
    storeId: idSchema.optional(),
    productId: coreIdSchema.optional(),
    walletId: idSchema.optional(),
    ...once,
  })
  .refine(({ storeId, productId }) => productId === undefined || storeId !== undefined)
  .refine(({ schedule, walletId }) => walletId === undefined || !isPerOrder(schedule));

/** What changes of a cost; `amount` counts from the day `validFrom`, and a null `walletId` takes it from no wallet. */
export const expenseChangeBodySchema = z
  .strictObject({
    name: nameSchema.optional(),
    category: categorySchema.optional(),
    walletId: idSchema.nullable().optional(),
    amount: amountSchema.optional(),
    validFrom: z.iso.date().optional(),
    ...once,
  })
  .refine(({ amount, validFrom }) => (amount === undefined) === (validFrom === undefined))
  .refine((body) => Object.keys(body).length > Object.keys(once).length);

/** `endsOn` is the last day the cost may still count. */
export const expenseStopBodySchema = z.strictObject({ endsOn: z.iso.date(), ...once });

/** `amount` is what a booked cost or ad spend really was, 0 to cancel it. */
export const bookedCorrectionBodySchema = z.strictObject({ amount: amountOrNoneSchema, note: noteSchema, ...once });

/** `wallet` `none` keeps the costs a wallet could pay and none does; `dueWithin` those due in that many days. */
export const expensesQuerySchema = z.strictObject({
  wallet: z.literal('none').optional(),
  dueWithin: outlookWindowSchema.optional(),
  ...pageFields,
});

const bookedDays = { from: z.iso.date().optional(), to: z.iso.date().optional() };
const areInOrder = ({ from, to }: { readonly from?: string; readonly to?: string }): boolean =>
  from === undefined || to === undefined || from <= to;

/** A list of what was booked from the day `from` to the day `to`, both in it. */
export const bookedDaysQuerySchema = z.strictObject({ ...bookedDays, ...pageFields }).refine(areInOrder);

/** {@link bookedDaysQuerySchema}; `expenseId` keeps to what was booked for that cost. */
export const expenseEntriesQuerySchema = z
  .strictObject({ ...bookedDays, expenseId: idSchema.optional(), ...pageFields })
  .refine(areInOrder);

const monthSchema = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);

/** The salaries paid in one month, `YYYY-MM`. */
export const salariesQuerySchema = z.strictObject({ month: monthSchema, ...pageFields });

export interface ExpenseAmountView {
  readonly amount: number;
  readonly validFrom: string;
}

export interface ExpenseView {
  readonly id: string;
  readonly schedule: Schedule;
  readonly category: ExpenseCategory;
  readonly name: string;
  readonly storeId: string | null;
  readonly productId: string | null;
  /** Its name, also once deleted; null for no product. */
  readonly productName: string | null;
  readonly walletId: string | null;
  readonly startsOn: string;
  readonly nextDueOn: string | null;
  readonly endsOn: string | null;
  readonly isEnded: boolean;
  /** Whole DZD, on the day it falls due next, or else today. */
  readonly amount: number;
  /** Every amount set for it, the latest day first. */
  readonly amounts: readonly ExpenseAmountView[];
}

export interface ExpensesView {
  readonly rows: readonly ExpenseView[];
  readonly nextCursor: string | null;
}

/** What put a booked amount right: `amount` is what it added, below 0 when it took off. */
export interface CorrectionView {
  readonly id: string;
  readonly amount: number;
  readonly note: string | null;
  readonly actorId: string | null;
  readonly createdAt: string;
}

export interface ExpenseEntryView {
  readonly kind: 'cost';
  readonly id: string;
  readonly expenseId: string;
  readonly name: string;
  readonly category: ExpenseCategory;
  readonly storeId: string | null;
  readonly productId: string | null;
  /** Its name, also once deleted; null for no product. */
  readonly productName: string | null;
  readonly walletId: string | null;
  readonly dueOn: string;
  /** Who added the cost; it books its payments by itself. */
  readonly actorId: string | null;
  readonly bookedAmount: number;
  /** `bookedAmount` with its corrections, whole DZD. */
  readonly amount: number;
  readonly corrections: readonly CorrectionView[];
}

/** Every salary paid in `month`, `YYYY-MM`, as one amount, whatever days were asked for. */
export interface SalariesOfMonthView {
  readonly kind: 'salaries';
  readonly category: 'salaries';
  readonly month: string;
  readonly amount: number;
}

export interface ExpenseEntriesView {
  readonly rows: readonly (ExpenseEntryView | SalariesOfMonthView)[];
  readonly nextCursor: string | null;
  /** The name of the cost the list keeps to; null when it keeps to none. */
  readonly costName: string | null;
  readonly members: MemberNamesView;
}

export interface SalaryPaymentRowView {
  readonly id: string;
  readonly memberId: string;
  /** Null when Team no longer knows the member. */
  readonly name: string | null;
  readonly paidOn: string;
  readonly bookedAmount: number;
  /** `bookedAmount` with its corrections, whole DZD. */
  readonly amount: number;
  readonly corrections: readonly CorrectionView[];
}

export interface SalariesView {
  readonly rows: readonly SalaryPaymentRowView[];
  readonly nextCursor: string | null;
  /** Who corrected them. */
  readonly members: MemberNamesView;
}
