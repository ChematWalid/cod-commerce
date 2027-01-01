import { daysAfter, type ExpenseCategory, isPerOrder, type Schedule } from '@cod/shared';
import { ExpenseDayOutOfRangeError, ExpenseEndedError } from './cost-errors';

export interface CostScope {
  readonly storeId: string | null;
  readonly productId: string | null;
}

export interface NewExpense extends CostScope {
  readonly schedule: Schedule;
  readonly category: ExpenseCategory;
  readonly name: string;
  readonly walletId: string | null;
  readonly startsOn: string;
}

export interface Expense extends NewExpense {
  readonly id: string;
  readonly nextDueOn: string | null;
  readonly endsOn: string | null;
}

export interface DatedAmount {
  readonly amount: number;
  readonly validFrom: string;
}

/** `correct` changes days that are over or were booked; `edit` only what is still to come. */
export type CostRight = 'edit' | 'correct';
export type RequireRight = (right: CostRight) => void;

export type PastChangeKind = 'ended-in-past' | 'category';

export interface Ending {
  readonly endsOn: string;
  readonly firstDayChanged: string;
  readonly right: CostRight;
}

const firstOf = (day: string, other: string | null): string => (other === null || day < other ? day : other);

export const isEnded = ({ schedule, nextDueOn, endsOn }: Expense, today: string): boolean =>
  isPerOrder(schedule) ? endsOn !== null && endsOn < today : nextDueOn === null;

export const dueUntil = (day: string | null, endsOn: string | null): string | null =>
  day !== null && endsOn !== null && day > endsOn ? null : day;

export function requireStillDue({ schedule, nextDueOn }: Expense): void {
  if (!isPerOrder(schedule) && nextDueOn === null) throw new ExpenseEndedError();
}

export function endingOf(expense: Expense, lastDay: string, today: string): Ending {
  requireStillDue(expense);
  const { schedule, startsOn } = expense;
  if (!isPerOrder(schedule) && lastDay < today) throw new ExpenseDayOutOfRangeError();
  const dayBeforeStart = daysAfter(startsOn, -1);
  const endsOn = lastDay < dayBeforeStart ? dayBeforeStart : lastDay;
  const firstDayChanged = daysAfter(firstOf(endsOn, expense.endsOn), 1);
  return { endsOn, firstDayChanged, right: firstDayChanged <= today ? 'correct' : 'edit' };
}

export function rightForAmount(
  { schedule, startsOn, endsOn }: Expense,
  validFrom: string,
  { lastBookedOn, today }: { readonly lastBookedOn: string | null; readonly today: string },
): CostRight {
  const isBooked = lastBookedOn !== null && validFrom <= lastBookedOn;
  const isAfterEnd = endsOn !== null && validFrom > endsOn;
  if (validFrom < startsOn || isBooked || isAfterEnd) throw new ExpenseDayOutOfRangeError();
  return isPerOrder(schedule) && validFrom < today ? 'correct' : 'edit';
}

export const rightForCategory = (
  { schedule, startsOn }: Expense,
  { lastBookedOn, today }: { readonly lastBookedOn: string | null; readonly today: string },
): CostRight => (lastBookedOn !== null || (isPerOrder(schedule) && startsOn <= today) ? 'correct' : 'edit');
