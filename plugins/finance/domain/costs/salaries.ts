import { monthOf } from '@cod/shared';
import type { BookedDays } from '../ports/expenses.port';

export interface MonthlySalary {
  readonly memberId: string;
  readonly amount: number;
}

export const salariesLeft = (salaries: readonly MonthlySalary[], bookedOf: ReadonlyMap<string, number>): number =>
  salaries.reduce((sum, { memberId, amount }) => sum + Math.max(amount - (bookedOf.get(memberId) ?? 0), 0), 0);

export const wholeMonthsOf = ({ from, to }: BookedDays): BookedDays => ({
  from: from === undefined ? undefined : monthOf(from).first,
  to: to === undefined ? undefined : monthOf(to).last,
});
