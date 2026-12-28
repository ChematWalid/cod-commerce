import { describe, expect, it } from 'vitest';
import { cashToCollectOf, exchangeSettlementOf } from '../src/returns/exchange';

const AT = new Date('2026-12-23T10:00:00Z');
const PLACED = { status: 'Pending', deliveredAt: null, returnedAt: null, lostAt: null, dispatchedAt: null } as const;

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
  it('is the total of an ordinary order, whatever became of it', () => {
    for (const status of ['Pending', 'Delivered', 'Returned', 'Cancelled'] as const) {
      expect(cashToCollectOf({ ...PLACED, status, total: 9_600, exchangeCredit: null })).toBe(9_600);
    }
  });

  it('is what the credit leaves of an exchange, and nothing once it did not happen', () => {
    const exchange = { ...PLACED, total: 4_500, exchangeCredit: 3_000 };
    expect(cashToCollectOf(exchange)).toBe(1_500);
    expect(cashToCollectOf({ ...exchange, status: 'Delivered', deliveredAt: AT })).toBe(1_500);
    expect(cashToCollectOf({ ...exchange, status: 'Returned', returnedAt: AT })).toBe(0);
    expect(cashToCollectOf({ ...exchange, status: 'Returned', lostAt: AT })).toBe(0);
    expect(cashToCollectOf({ ...exchange, exchangeCredit: 0 })).toBe(4_500);
  });
});
