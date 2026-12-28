import { describe, expect, it } from 'vitest';
import { payoutStateOf } from '../../domain/awaiting-payout';

const AT = new Date('2026-12-24T12:00:00Z');
const ORDER: Parameters<typeof payoutStateOf>[0] = {
  ...{ status: 'Shipped', deliveredAt: null, returnedAt: null, lostAt: null, payoutState: null },
  ...{ total: 3_500, exchangeCredit: null, acceptedTotal: null, returnedCash: null },
};
const DELIVERED = { ...ORDER, status: 'Delivered', deliveredAt: AT } as const;
const RETURNED = { ...ORDER, status: 'Returned', returnedAt: AT } as const;

describe('the payout of an order (D6300)', () => {
  it.each<[string, typeof ORDER, string | null]>([
    ['on its way', ORDER, null],
    ['delivered', DELIVERED, 'awaiting'],
    ['cancelled and delivered anyway', { ...DELIVERED, status: 'Cancelled' }, 'awaiting'],
    ['delivered and brought back later', { ...DELIVERED, returnedAt: AT }, 'awaiting'],
    ['partly accepted', { ...DELIVERED, acceptedTotal: 2_500 }, 'awaiting'],
    ['accepted for nothing', { ...DELIVERED, acceptedTotal: 0 }, null],
    ['an exchange its credit covers', { ...DELIVERED, exchangeCredit: 3_500 }, null],
    ['marked Delivered without a parcel', { ...ORDER, status: 'Delivered' }, null],
    ['returned', RETURNED, null],
    ['returned by a buyer who paid the delivery', { ...RETURNED, returnedCash: 500 }, 'awaiting'],
    ['already paid', { ...DELIVERED, payoutState: 'paid' }, 'paid'],
  ])('of one %s', (_case, order, state) => {
    expect(payoutStateOf(order)).toBe(state);
  });
});
