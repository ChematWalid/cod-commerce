import { describe, expect, it } from 'vitest';
import { type CashFacts, cashToCollectOf, exchangeSettlementOf } from '../src/returns/exchange';

const AT = new Date('2026-12-23T10:00:00Z');
const PLACED: Omit<CashFacts, 'total' | 'exchangeCredit'> = {
  ...{ status: 'Pending', deliveredAt: null, returnedAt: null, lostAt: null, dispatchedAt: null },
  ...{ acceptedTotal: null, returnedCash: null },
};

describe('the money of an exchange (D5307, D5322)', () => {
  it.each([
    ['the ruling: 2,000 of goods and 500 of delivery against 3,000', 2_500, 3_000, { collect: 0, owed: 500 }],
    ['worth more than the credit', 4_500, 3_000, { collect: 1_500, owed: 0 }],
    ['worth exactly the credit', 3_000, 3_000, { collect: 0, owed: 0 }],
    ['for goods worth nothing', 2_500, 0, { collect: 2_500, owed: 0 }],
  ])('collects the difference or owes it, never both: %s', (_case, total, credit, amounts) => {
    expect(exchangeSettlementOf({ total, credit, outcome: 'pending' })).toEqual({ state: 'pending', ...amounts });
    expect(exchangeSettlementOf({ total, credit, outcome: 'delivered' })).toEqual({ state: 'due', ...amounts });
    expect(exchangeSettlementOf({ total, credit, outcome: 'void' })).toEqual({ state: 'void', collect: 0, owed: 0 });
  });
});

describe('the cash a courier collects', () => {
  it('is the total of an ordinary order until its goods come back or are lost', () => {
    const order = { ...PLACED, total: 9_600, exchangeCredit: null };
    for (const status of ['Pending', 'Shipped', 'Delivered', 'Cancelled'] as const) {
      expect(cashToCollectOf({ ...order, status })).toBe(9_600);
    }
    expect(cashToCollectOf({ ...order, status: 'Returned' })).toBe(0);
    expect(cashToCollectOf({ ...order, status: 'Returned', returnedAt: AT })).toBe(0);
    expect(cashToCollectOf({ ...order, status: 'Returned', lostAt: AT })).toBe(0);
  });

  it('is what the credit leaves of an exchange, and nothing once it did not happen', () => {
    const exchange = { ...PLACED, total: 4_500, exchangeCredit: 3_000 };
    expect(cashToCollectOf(exchange)).toBe(1_500);
    expect(cashToCollectOf({ ...exchange, status: 'Delivered', deliveredAt: AT })).toBe(1_500);
    expect(cashToCollectOf({ ...exchange, status: 'Returned', returnedAt: AT })).toBe(0);
    expect(cashToCollectOf({ ...exchange, status: 'Returned', lostAt: AT })).toBe(0);
    expect(cashToCollectOf({ ...exchange, exchangeCredit: 0 })).toBe(4_500);
  });

  it('is what was really collected once the parcel ended with cash', () => {
    const order = { ...PLACED, total: 3_500, exchangeCredit: null };
    const delivered = { ...order, status: 'Delivered', deliveredAt: AT } as const;
    const returned = { ...order, status: 'Returned', returnedAt: AT } as const;

    expect(cashToCollectOf({ ...delivered, acceptedTotal: 2_500 })).toBe(2_500);
    expect(cashToCollectOf({ ...delivered, acceptedTotal: 0 })).toBe(0);
    expect(cashToCollectOf({ ...returned, returnedCash: 500 })).toBe(500);
    expect(cashToCollectOf({ ...returned, returnedCash: 500, exchangeCredit: 3_000 })).toBe(500);
  });
});
