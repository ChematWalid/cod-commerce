import { daysAfter } from '../time/business-day';
import schedules from './expense-schedules.json';

export type Schedule = keyof typeof schedules;

interface ScheduleRule {
  readonly every?: { readonly days: number } | { readonly months: number };
  readonly isPerOrder?: boolean;
}

const RULES: Readonly<Record<Schedule, ScheduleRule>> = schedules;

export const SCHEDULES = Object.keys(schedules) as [Schedule, ...Schedule[]];

/** Whether a cost of `schedule` counts on each delivered order, and so never falls due. */
export const isPerOrder = (schedule: Schedule): boolean => RULES[schedule].isPerOrder === true;

/** The schedules with a day to pay on, so that a wallet may pay them. */
export const DATED_SCHEDULES: readonly Schedule[] = SCHEDULES.filter((schedule) => !isPerOrder(schedule));

/** Whether a cost of `schedule` falls due again and again. */
export const isRecurring = (schedule: Schedule): boolean => RULES[schedule].every !== undefined;

export const RECURRING_SCHEDULES: readonly Schedule[] = SCHEDULES.filter(isRecurring);

const MONTHS_IN_YEAR = 12;
const YEAR_DIGITS = 4;
const PART_DIGITS = 2;
const padded = (value: number, digits: number): string => String(value).padStart(digits, '0');

function monthsAfter(day: string, count: number): string {
  const [year = 0, month = 0, dayOfMonth = 0] = day.split('-').map(Number);
  const months = year * MONTHS_IN_YEAR + (month - 1) + count;
  const [inYear, monthIndex] = [Math.floor(months / MONTHS_IN_YEAR), months % MONTHS_IN_YEAR];
  const lastOfMonth = new Date(Date.UTC(inYear, monthIndex + 1, 0)).getUTCDate();
  const parts = [padded(inYear, YEAR_DIGITS), padded(monthIndex + 1, PART_DIGITS)];
  return [...parts, padded(Math.min(dayOfMonth, lastOfMonth), PART_DIGITS)].join('-');
}

function* dueDaysFrom(schedule: Schedule, startsOn: string): Generator<string, undefined> {
  if (isPerOrder(schedule)) return;
  yield startsOn;
  const { every } = RULES[schedule];
  if (every === undefined) return;
  for (let turn = 1; ; turn += 1) {
    yield 'days' in every ? daysAfter(startsOn, turn * every.days) : monthsAfter(startsOn, turn * every.months);
  }
}

/** The days a cost falls due, later than `after` and up to `upTo`, each counted from the first one. */
export function dueDaysOf(schedule: Schedule, startsOn: string, after: string | null, upTo: string): readonly string[] {
  const days: string[] = [];
  for (const day of dueDaysFrom(schedule, startsOn)) {
    if (day > upTo) break;
    if (after === null || day > after) days.push(day);
  }
  return days;
}

/** The first day a cost falls due later than `after`, null when it never does again. */
export function nextDueDayOf(schedule: Schedule, startsOn: string, after: string | null): string | null {
  for (const day of dueDaysFrom(schedule, startsOn)) {
    if (after === null || day > after) return day;
  }
  return null;
}
