import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { differenceTo, standingAmountOf } from '../../domain/costs/correction';
import { endingOf, type Expense, isEnded, rightForAmount, rightForCategory } from '../../domain/costs/expense';

const TODAY = '2027-01-15';
const rent: Expense = {
  ...{ id: '1', storeId: null, productId: null, schedule: 'monthly', category: 'rent', name: 'Rent', walletId: '7' },
  ...{ startsOn: '2027-01-01', nextDueOn: '2027-02-01', endsOn: null },
};
const tape: Expense = { ...rent, schedule: 'per-order', walletId: null, nextDueOn: null };
const coded = (code: string) => expect.objectContaining({ code }) as Error;

describe('the last day of a cost', () => {
  it('is today or later for one that is booked', () => {
    expect(endingOf(rent, TODAY, TODAY)).toMatchObject({ endsOn: TODAY, pastChangedFrom: null });
    expect(() => endingOf(rent, '2027-01-14', TODAY)).toThrow(coded(C.EXPENSE_STOP_IN_PAST));
  });

  it('is the day before it starts when it never comes to begin', () => {
    const coming = { ...rent, startsOn: '2027-03-01', nextDueOn: '2027-03-01' };

    expect(endingOf(coming, TODAY, TODAY)).toMatchObject({ endsOn: '2027-02-28', pastChangedFrom: null });
  });

  it('is not moved once nothing of it falls due', () => {
    expect(() => endingOf({ ...rent, nextDueOn: null }, TODAY, TODAY)).toThrow(coded(C.EXPENSE_ENDED));
  });

  it.each([
    [null, '2027-01-15', null],
    [null, '9999-12-31', null],
    [null, '2027-01-14', '2027-01-15'],
    [null, '2027-01-08', '2027-01-09'],
    ['2027-01-08', '2027-01-20', '2027-01-09'],
    ['2027-01-08', '2027-01-08', null],
    ['2027-01-20', '2027-01-18', null],
    [null, '2026-06-01', '2027-01-01'],
  ])('of a cost of each order, from %s to %s, changes the past from %s', (endsOn, lastDay, pastChangedFrom) => {
    expect(endingOf({ ...tape, endsOn }, lastDay, TODAY).pastChangedFrom).toBe(pastChangedFrom);
  });
});

describe('a new amount', () => {
  it('counts from a day after the last one booked', () => {
    const booked = { lastBookedOn: '2027-01-01', today: TODAY };

    expect(rightForAmount(rent, '2027-01-02', booked)).toBe('edit');
    expect(() => rightForAmount(rent, '2027-01-01', booked)).toThrow(coded(C.EXPENSE_DAY_OUT_OF_RANGE));
  });

  it('counts while the cost runs', () => {
    const none = { lastBookedOn: null, today: TODAY };

    expect(() => rightForAmount(rent, '2026-12-31', none)).toThrow(coded(C.EXPENSE_DAY_OUT_OF_RANGE));
    expect(() => rightForAmount({ ...rent, endsOn: '2027-02-10' }, '2027-02-11', none)).toThrow(
      coded(C.EXPENSE_DAY_OUT_OF_RANGE),
    );
  });

  it('of a cost of each order needs the right to correct for a day before today', () => {
    const none = { lastBookedOn: null, today: TODAY };

    expect(rightForAmount(tape, TODAY, none)).toBe('edit');
    expect(rightForAmount(tape, '2027-01-14', none)).toBe('correct');
  });
});

describe('another category', () => {
  it('needs the right to correct once it changes days that were counted', () => {
    const coming = { ...tape, startsOn: '2027-01-16' };

    expect(rightForCategory(rent, { lastBookedOn: null, today: TODAY })).toBe('edit');
    expect(rightForCategory(rent, { lastBookedOn: '2027-01-01', today: TODAY })).toBe('correct');
    expect(rightForCategory(coming, { lastBookedOn: null, today: TODAY })).toBe('edit');
    expect(rightForCategory(tape, { lastBookedOn: null, today: TODAY })).toBe('correct');
  });
});

describe('a cost that has ended', () => {
  it('has nothing left to fall due, or its last day is over', () => {
    expect([rent, { ...rent, nextDueOn: null }].map((cost) => isEnded(cost, TODAY))).toEqual([false, true]);
    expect([null, TODAY, '2027-01-14'].map((endsOn) => isEnded({ ...tape, endsOn }, TODAY))).toEqual([
      ...[false, false, true],
    ]);
    expect(isEnded({ ...tape, startsOn: '2027-02-01', endsOn: '2027-01-31' }, TODAY)).toBe(true);
  });
});

describe('putting a booked amount right', () => {
  it('adds the difference to what stands', () => {
    expect(differenceTo(18_000, 20_000)).toBe(-2_000);
    expect(differenceTo(0, standingAmountOf(20_000, [{ amount: -2_000 }]))).toBe(-18_000);
  });

  it.each([-1, 0.5, Number.NaN])('never makes it %d', (wanted) => {
    expect(() => differenceTo(wanted, 20_000)).toThrow(coded(C.INVALID_AMOUNT));
  });
});
