import { describe, expect, it } from 'vitest';
import { type CollectedCashFacts, collectedCashOf, exchangeOutcomeOf, orderExchangeOf, reachedBuyer } from '../../src';

const AT = new Date('2026-12-23T10:00:00Z');
const ORDER: CollectedCashFacts = {
  ...{ status: 'Shipped', deliveredAt: null, returnedAt: null, lostAt: null },
  ...{ total: 3_500, exchangeCredit: null, acceptedTotal: null, returnedCash: null },
};
const DELIVERED = { status: 'Delivered', deliveredAt: AT } as const;
const RETURNED = { status: 'Returned', returnedAt: AT } as const;

describe('the cash collected on an order (D6301)', () => {
  it.each<[string, Partial<CollectedCashFacts>, number]>([
    ['on its way', {}, 0],
    ['delivered', DELIVERED, 3_500],
    ['cancelled and delivered anyway', { status: 'Cancelled', deliveredAt: AT }, 3_500],
    ['cancelled and never delivered', { status: 'Cancelled' }, 0],
    ['marked Delivered by an administrator', { status: 'Delivered' }, 3_500],
    ['marked Delivered whose parcel came back', { status: 'Delivered', returnedAt: AT }, 0],
    ['marked Delivered whose parcel was lost', { status: 'Delivered', lostAt: AT }, 0],
    ['delivered and brought back later', { ...DELIVERED, returnedAt: AT }, 3_500],
    ['returned', RETURNED, 0],
    ['partly accepted', { ...DELIVERED, acceptedTotal: 2_500 }, 2_500],
    ['accepted for nothing', { ...DELIVERED, acceptedTotal: 0 }, 0],
    ['on its way with an accepted amount', { acceptedTotal: 2_500 }, 0],
    ['lost with an accepted amount', { status: 'Returned', lostAt: AT, acceptedTotal: 2_500 }, 0],
    ['returned by a buyer who paid the delivery', { ...RETURNED, returnedCash: 500 }, 500],
    ['delivered with a returned cash', { ...DELIVERED, returnedCash: 500 }, 3_500],
    ['lost with a returned cash', { ...RETURNED, lostAt: AT, returnedCash: 500 }, 0],
    ['on its way with a returned cash', { returnedCash: 500 }, 0],
    ['an exchange its credit covers', { ...DELIVERED, total: 2_500, exchangeCredit: 3_000 }, 0],
    ['an exchange worth more than its credit', { ...DELIVERED, total: 2_500, exchangeCredit: 1_000 }, 1_500],
    ['an exchange that came back with cash', { ...RETURNED, exchangeCredit: 3_000, returnedCash: 500 }, 500],
  ])('of one %s', (_case, facts, cash) => {
    expect(collectedCashOf({ ...ORDER, ...facts })).toBe(cash);
  });

  it('is not the test of delivery: an exchange can reach its buyer for nothing, a refused parcel can carry cash', () => {
    const exchange: CollectedCashFacts = { ...ORDER, ...DELIVERED, exchangeCredit: 9_000 };
    const refused: CollectedCashFacts = { ...ORDER, ...RETURNED, returnedCash: 500 };

    expect([reachedBuyer(exchange), collectedCashOf(exchange)]).toEqual([true, 0]);
    expect([reachedBuyer(refused), collectedCashOf(refused)]).toEqual([false, 500]);
  });
});

describe('the money of an exchange whose parcel ended', () => {
  const exchange = (facts: Partial<CollectedCashFacts>) => ({
    ...{ ...ORDER, total: 5_000, exchangeCredit: 3_000, dispatchedAt: AT },
    ...{ exchangeOfOrderId: '1', exchangeSiblingOrderId: null, ...facts },
  });

  it.each([
    ['came back', { returnedAt: AT }],
    ['was lost', { lostAt: AT }],
  ])('is nothing when it was marked Delivered and %s', (_case, end) => {
    const facts = exchange({ status: 'Delivered', total: 2_500, ...end });

    expect(exchangeOutcomeOf(facts)).toBe('void');
    expect(orderExchangeOf(facts)?.money).toMatchObject({ state: 'void', collect: 0, owed: 0 });
  });

  it('stays void with nothing owed when its buyer kept nothing and paid the delivery', () => {
    expect(orderExchangeOf(exchange({ ...RETURNED, returnedCash: 500 }))?.money).toMatchObject({
      ...{ state: 'void', collect: 0, owed: 0 },
    });
  });

  it.each([
    [2_500, 0, 500],
    [4_500, 1_500, 0],
    [3_000, 0, 0],
  ])('follows the exchange rule for what was kept, worth %i with the delivery', (acceptedTotal, collect, owed) => {
    const facts = exchange({ ...DELIVERED, acceptedTotal });

    expect(collectedCashOf(facts)).toBe(collect);
    expect(orderExchangeOf(facts)?.money).toEqual({ credit: 3_000, state: 'due', collect, owed });
  });
});
