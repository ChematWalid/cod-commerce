import { monthOf } from '@cod/shared';
import { standingAmountOf } from '../../domain/costs/correction';
import { ExpenseEntryNotFoundError } from '../../domain/costs/cost-errors';
import type { BookedAmounts } from '../../domain/ports/booked-amounts.port';
import type {
  ListedSalary,
  PaidSalary,
  Salaries,
  SalariesOfMonth,
  SalaryCharge,
} from '../../domain/ports/salaries.port';

type Entry = SalaryCharge & { readonly id: string };

export const PAID: PaidSalary = {
  ...{ paymentId: '61', memberId: '71', administratorId: 8, amount: 30_000 },
  paidAt: new Date('2027-01-15T10:00:00Z'),
};

const dayStart = (day: string): Date => new Date(`${day}T00:00:00Z`);

export function salaryEntries(nextId: () => string) {
  const entries: Entry[] = [];
  const corrections: { readonly aboutId: string; readonly amount: number }[] = [];
  const correctionsOf = (id: string) => corrections.filter(({ aboutId }) => aboutId === id);
  const standingOf = ({ id, amount }: Entry): number => standingAmountOf(amount, correctionsOf(id));
  const between = ({ from = '', to = '9' }: { readonly from?: string; readonly to?: string }): Entry[] =>
    entries.filter(({ paidOn }) => paidOn >= from && paidOn <= to);

  const salaries: Salaries = {
    book: (_tx, charge) => {
      const id = nextId();
      entries.push({ ...charge, id });
      return Promise.resolve(id);
    },
    latestFirst: (_scope, days, { limit }) =>
      Promise.resolve(
        between(days)
          .reverse()
          .slice(0, limit)
          .map(({ id, memberId, paidOn, amount }): ListedSalary => ({
            ...{ id, memberId, paidOn, amount, occurredAt: dayStart(paidOn), corrections: [] },
          })),
      ),
    byMonth: (_scope, days) => {
      const months = new Map<string, number>();
      for (const entry of between(days)) {
        const month = entry.paidOn.slice(0, 'YYYY-MM'.length);
        months.set(month, (months.get(month) ?? 0) + standingOf(entry));
      }
      return Promise.resolve(
        [...months].map(([month, amount]): SalariesOfMonth => ({
          month,
          amount,
          id: '1',
          occurredAt: dayStart(monthOf(month).last),
        })),
      );
    },
  };
  const booked: BookedAmounts = {
    kind: 'salary',
    ledgerType: 'salary-correction',
    change: 'salary-corrected',
    lockStanding: (_tx, id) => {
      const entry = entries.find((one) => one.id === id);
      if (entry === undefined) return Promise.reject(new ExpenseEntryNotFoundError());
      const { walletId, administratorId } = entry;
      return Promise.resolve({
        ...{ id, standing: standingOf(entry), walletId, currency: 'DZD', storeId: null },
        paidToAdministratorId: administratorId,
      });
    },
    appendCorrection: (_tx, aboutId, { amount }) => {
      corrections.push({ aboutId, amount });
      return Promise.resolve(nextId());
    },
  };
  return { entries, corrections, salaries, booked };
}
