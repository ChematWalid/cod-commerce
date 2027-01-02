import { expect, it, vi } from 'vitest';
import { EXPENSE_CATEGORIES, newExpenseBodySchema } from '../../src/index';

vi.mock('../../src/finance/expense-categories.json', () => ({
  default: {
    rent: { label: { ar: 'كراء', en: 'Lease' } },
    salaries: { label: { ar: 'أجور', en: 'Wages' }, bookedBy: 'team' },
  },
}));

const isTaken = (category: string): boolean =>
  newExpenseBodySchema.safeParse({
    ...{ schedule: 'once', category, name: 'Shop', amount: 1, startsOn: '2027-01-01' },
    idempotencyKey: '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11',
  }).success;

it('a renamed category is still the same one, known by its key alone', () => {
  expect(EXPENSE_CATEGORIES.map(({ label }) => label.en)).toEqual(['Lease', 'Wages']);
  expect(['rent', 'salaries', 'Lease', 'Wages'].map(isTaken)).toEqual([true, false, false, false]);
});
