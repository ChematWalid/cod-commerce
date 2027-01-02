import { adSpendBodySchema, exchangeRateBodySchema, FINANCE_ERROR_CODES, platformLabelOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { costAccessOf } from '../../dashboard/costs/model/access';
import { emptyAdSpendOn, missingRateOf, readAdSpend } from '../../dashboard/costs/model/ad-spend-form';
import { FOR_THE_BUSINESS, pickedFor } from '../../dashboard/costs/model/cost-for';
import { earliestRateDay, rateTextOf, readRate } from '../../dashboard/costs/model/rate-form';
import { FinanceApiError } from '../../dashboard/model/errors';

const TODAY = '2027-01-15';
const ONCE = { idempotencyKey: '5f0c7a52-6a51-4a0e-9a8e-3f1f0a0d9b11' };

describe('money spent on ads', () => {
  const typed = { ...emptyAdSpendOn(TODAY), amount: '12.50', currency: 'USD', adId: '238' } as const;

  it('is sent in the smallest unit of its currency, with an ad only beside its product', () => {
    const costFor = pickedFor(FOR_THE_BUSINESS, { id: '12', title: 'Watch', storeId: '7' });
    const withProduct = readAdSpend({ ...typed, costFor }, '2').body;

    expect(withProduct).toMatchObject({ amount: 1_250, currency: 'USD', productId: '12', adId: '238', walletId: '2' });
    expect(readAdSpend(typed, null).body).not.toHaveProperty('adId');
    for (const body of [withProduct, readAdSpend(typed, null).body]) {
      expect(adSpendBodySchema.safeParse({ ...body, ...ONCE }).success).toBe(true);
    }
  });

  const missing = (...setWithAnyOf: readonly string[]) =>
    new FinanceApiError(422, FINANCE_ERROR_CODES.RATE_MISSING, { setWithAnyOf });
  const accessWith = (...keys: readonly string[]) => costAccessOf(new Set(['finance.ad-spend.view', ...keys]));
  const [EDITS, CORRECTS] = ['finance.exchange-rates.edit', 'finance.exchange-rates.correct'] as const;

  it.each([
    ['its first rate, to who sets rates', missing('edit', 'correct'), [EDITS], { maySet: true, neededKey: EDITS }],
    ['its first rate, to who corrects', missing('edit', 'correct'), [CORRECTS], { maySet: true, neededKey: EDITS }],
    ['its first rate, to neither', missing('edit', 'correct'), [], { maySet: false, neededKey: EDITS }],
    ['an earlier day, to who sets rates', missing('correct'), [EDITS], { maySet: false, neededKey: CORRECTS }],
    ['an earlier day, to who corrects', missing('correct'), [CORRECTS], { maySet: true, neededKey: CORRECTS }],
  ])('offers a missing rate only to who may save it: %s', (_case, error, keys, told) => {
    expect(missingRateOf(error, accessWith(...keys))).toEqual(told);
  });

  it('asks for a rate only when the server says that one is missing', () => {
    const conflict = new FinanceApiError(409, FINANCE_ERROR_CODES.CONFLICT);

    expect([conflict, null].map((error) => missingRateOf(error, accessWith(EDITS)))).toEqual([null, null]);
  });

  it('names a platform in both languages', () => {
    expect([platformLabelOf('tiktok', 'en'), platformLabelOf('tiktok', 'ar')]).toEqual(['TikTok', 'تيك توك']);
  });
});

describe('an exchange rate', () => {
  it('is typed for one unit and sent for a hundred', () => {
    const { write, problems } = readRate({ currency: 'USD', rate: '245,5', validFrom: TODAY });

    expect([write.body, problems]).toEqual([{ currency: 'USD', dzdPer100: 24_550, validFrom: TODAY }, {}]);
    expect(exchangeRateBodySchema.safeParse({ ...write.body, ...ONCE }).success).toBe(true);
    expect(rateTextOf(24_550, 'en')).toBe('245.50');
  });

  it.each(['', '0', 'x'])('is asked for again when it reads %j', (rate) => {
    expect(readRate({ currency: 'EUR', rate, validFrom: '' }).problems).toEqual({
      ...{ rate: 'finance.rate-needed', validFrom: 'finance.day-needed' },
    });
  });

  it('may start in the past when it is the first of its currency, or for who corrects', () => {
    const rates = [{ currency: 'USD' }] as const;
    const dayOf = (currency: 'USD' | 'EUR', mayChangePast: boolean) =>
      earliestRateDay(currency, rates, { today: TODAY, mayChangePast });

    expect([dayOf('USD', false), dayOf('USD', true), dayOf('EUR', false)]).toEqual([TODAY, undefined, undefined]);
  });
});
