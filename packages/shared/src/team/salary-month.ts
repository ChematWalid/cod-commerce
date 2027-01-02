import { daysAfter, monthOf } from '../time/business-day';

const PAYABLE_MONTHS = 12;
const ISO_MONTH_LENGTH = 'YYYY-MM'.length;

export const salaryMonthOf = (day: string): string => day.slice(0, ISO_MONTH_LENGTH);

/** The months (`YYYY-MM`) a salary can be paid for on `today`, newest first. */
export function payableMonths(today: string): readonly string[] {
  const months: string[] = [];
  let day = today;
  while (months.length < PAYABLE_MONTHS) {
    months.push(salaryMonthOf(day));
    day = daysAfter(monthOf(day).first, -1);
  }
  return months;
}
