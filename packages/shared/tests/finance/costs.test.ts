import { describe, expect, it } from 'vitest';
import {
  AD_PLATFORMS,
  adSpendBodySchema,
  bookedCorrectionBodySchema,
  bookedDaysQuerySchema,
  DZD_PER_100_MAX,
  dzdOf,
  EXPENSE_CATEGORIES,
  exchangeRateBodySchema,
  expenseChangeBodySchema,
  FINANCE_AMOUNT_MAX,
  newExpenseBodySchema,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('foreign cents in DZD', () => {
  it.each([
    [10_050, 24_550, 24_673],
    [0, 24_550, 0],
    [1, 5_000, 1],
    [1, 4_999, 0],
    [FINANCE_AMOUNT_MAX, 24_551, 2_455_100_000_000],
  ])('%d at %d for 100 is %d', (cents, rate, dzd) => {
    expect(dzdOf(cents, rate)).toBe(dzd);
  });
});

describe('the body of a new cost', () => {
  const body = {
    ...{ schedule: 'monthly', category: 'rent', name: 'Shop rent', amount: 20_000, startsOn: '2027-01-01' },
    idempotencyKey,
  };

  it.each([
    [true, {}],
    [true, { storeId: '5', productId: '8', walletId: '7' }],
    [true, { schedule: 'per-order' }],
    [false, { schedule: 'per-order', walletId: '7' }],
    [false, { productId: '8' }],
    [false, { storeId: '5', productId: '99999999999' }],
    [false, { category: 'salaries' }],
    [false, { category: 'commissions' }],
    [false, { category: 'Rent' }],
    [false, { category: 'toString' }],
    [false, { schedule: 'daily' }],
    [false, { amount: 0 }],
    [false, { amount: 1.5 }],
    [false, { name: ' ' }],
    [false, { startsOn: '2027-02-30' }],
    [false, { businessId: '1' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(newExpenseBodySchema, { ...body, ...change })).toBe(isTaken);
  });

  it('offers every category that nothing else books', () => {
    const typed = EXPENSE_CATEGORIES.filter(({ key }) => takes(newExpenseBodySchema, { ...body, category: key }));

    expect(typed.map(({ key }) => key)).toEqual([
      ...['packaging', 'confirmation-calls', 'photo-shoot', 'influencer', 'rent', 'calls', 'outside-staff', 'other'],
    ]);
  });
});

describe('the body that changes a cost', () => {
  it.each([
    [true, { name: 'Office rent' }],
    [true, { walletId: null }],
    [true, { amount: 22_000, validFrom: '2027-02-01' }],
    [false, {}],
    [false, { amount: 22_000 }],
    [false, { validFrom: '2027-02-01' }],
    [false, { category: 'salaries' }],
    [false, { storeId: '5' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(expenseChangeBodySchema, { ...change, idempotencyKey })).toBe(isTaken);
  });
});

describe('the body that corrects a booked amount', () => {
  it.each([
    [true, { amount: 0 }],
    [true, { amount: 18_000 }],
    [false, { amount: -1 }],
    [false, { amount: 5, note: undefined }],
    [false, { amount: 5, note: '  ' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(bookedCorrectionBodySchema, { note: 'typed wrong', idempotencyKey, ...change })).toBe(isTaken);
  });
});

describe('the body of ad spend', () => {
  const body = { platform: 'meta', currency: 'USD', amount: 10_050, spentOn: '2027-01-01', idempotencyKey };

  it.each([
    [true, {}],
    [true, { currency: 'DZD', storeId: '5', productId: '8', adId: '2385' }],
    [false, { adId: '2385' }],
    [false, { productId: '8' }],
    [false, { storeId: '5', adId: '2385' }],
    [false, { platform: 'radio' }],
    [false, { currency: 'GBP' }],
    [false, { amount: 0 }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(adSpendBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body of an exchange rate', () => {
  const body = { currency: 'USD', dzdPer100: 24_550, validFrom: '2027-01-01', idempotencyKey };

  it.each([
    [true, {}],
    [true, { currency: 'EUR', dzdPer100: DZD_PER_100_MAX }],
    [false, { currency: 'DZD' }],
    [false, { dzdPer100: 0 }],
    [false, { dzdPer100: 245.5 }],
    [false, { dzdPer100: DZD_PER_100_MAX + 1 }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(exchangeRateBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the days of a list', () => {
  it('may be one day, and never end before they begin', () => {
    expect(takes(bookedDaysQuerySchema, { from: '2027-01-01', to: '2027-01-01' })).toBe(true);
    expect(takes(bookedDaysQuerySchema, { from: '2027-01-02', to: '2027-01-01' })).toBe(false);
  });
});

describe('the words a merchant reads', () => {
  it('are there in both languages for every category and platform', () => {
    for (const { label } of [...EXPENSE_CATEGORIES, ...AD_PLATFORMS]) {
      expect([label.ar, label.en].every((text) => text.trim() !== '')).toBe(true);
    }
  });
});
