import { z } from 'zod';
import { isCleanLine } from '../collections/fields';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { isPerOrder, type Schedule, SCHEDULES } from './due-days';
import categories from './expense-categories.json';
import { amountOrNoneSchema, amountSchema, noteSchema, once, pageFields } from './fields';
import { EXPENSE_NAME_MAX } from './limits';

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
  .refine(({ idempotencyKey: _key, ...change }) => Object.values(change).some((value) => value !== undefined));

/** `endsOn` is the last day the cost may still count. */
export const expenseStopBodySchema = z.strictObject({ endsOn: z.iso.date(), ...once });

/** `amount` is what a booked cost or ad spend really was, 0 to cancel it. */
export const bookedCorrectionBodySchema = z.strictObject({ amount: amountOrNoneSchema, note: noteSchema, ...once });

export const expensesQuerySchema = z.strictObject(pageFields);

/** A list of what was booked from the day `from` to the day `to`, both in it. */
export const bookedDaysQuerySchema = z
  .strictObject({ from: z.iso.date().optional(), to: z.iso.date().optional(), ...pageFields })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to);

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
  readonly id: string;
  readonly expenseId: string;
  readonly name: string;
  readonly category: ExpenseCategory;
  readonly storeId: string | null;
  readonly productId: string | null;
  readonly walletId: string | null;
  readonly dueOn: string;
  readonly bookedAmount: number;
  /** `bookedAmount` with its corrections, whole DZD. */
  readonly amount: number;
  readonly corrections: readonly CorrectionView[];
}

export interface ExpenseEntriesView {
  readonly rows: readonly ExpenseEntryView[];
  readonly nextCursor: string | null;
}
