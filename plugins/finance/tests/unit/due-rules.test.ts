import { describe, expect, it } from 'vitest';
import { dueStateOf } from '../../domain/dues/due';
import { owedOnExchange } from '../../domain/dues/proposal';
import { DUE_STANDING_CASES } from '../fakes/due-standing-cases';
import { refundOrder } from '../fakes/due-world';

describe('where a refund stands (D6321)', () => {
  it.each(DUE_STANDING_CASES)('%s', (_name, entries, expected) => {
    const rows = entries.map(({ kind, amount, correctsIndex }, index) => ({
      ...{ id: String(index), kind, amount },
      correctsId: correctsIndex === undefined ? null : String(correctsIndex),
    }));

    expect(dueStateOf(rows)).toEqual(expected);
  });

  it('is still owed when nobody said how much', () => {
    expect(dueStateOf([])).toEqual({ state: 'owed', amount: null, paid: 0, left: 0, toReview: false });
  });
});

describe('what is owed on an exchange (D6322)', () => {
  const exchange = (change = {}) =>
    owedOnExchange(refundOrder('11', { total: 2_500, exchangeCredit: 3_000, ...change }));

  it.each([
    ['delivered', {}, 500],
    ['accepted in part', { acceptedTotal: 2_000 }, 1_000],
    ['worth its credit', { total: 3_000 }, 0],
    ['on its way', { status: 'Shipped', deliveredAt: null }, 0],
    ['lost', { status: 'Returned', deliveredAt: null, lostAt: new Date() }, 0],
    ['no exchange', { exchangeCredit: null }, 0],
  ])('when it is %s', (_case, change, owed) => {
    expect(exchange(change)).toBe(owed);
  });
});
