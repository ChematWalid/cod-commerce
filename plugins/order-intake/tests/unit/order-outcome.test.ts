import { describe, expect, it } from 'vitest';
import { orderOutcomeOf, outcomeMarksOf } from '../../domain/order-outcome';

type Facts = Parameters<typeof orderOutcomeOf>[0];

const AT = new Date('2026-12-20T10:00:00Z');
const PLACED: Facts = {
  ...{ status: 'Confirmed', deliveredAt: null, returnedAt: null, lostAt: null },
  ...{ total: 3_500, exchangeCredit: null, acceptedTotal: null, returnedCash: null, acceptanceId: null },
  trackingStatus: null,
};
const DELIVERED: Facts = { ...PLACED, status: 'Delivered', deliveredAt: AT };
const RETURNED: Facts = { ...PLACED, status: 'Returned', returnedAt: AT };
const LOST: Facts = { ...PLACED, status: 'Returned', lostAt: AT };
const PARTLY: Facts = { ...DELIVERED, acceptanceId: '77', acceptedTotal: 2_500 };
const PAID_ON_RETURN: Facts = { ...RETURNED, acceptanceId: '78', returnedCash: 500 };

describe('what an ended order brought in (issue 811)', () => {
  it.each<[string, Facts, number | null, object]>([
    ['on its way', PLACED, null, {}],
    ['paid in full', DELIVERED, 3_500, {}],
    ['partly accepted', PARTLY, 2_500, { collected: 2_500, isPartlyAccepted: true }],
    ['partly accepted at the full price', { ...PARTLY, acceptedTotal: 3_500 }, 3_500, { isPartlyAccepted: true }],
    ['kept whole, as staff said', { ...DELIVERED, acceptanceId: '79' }, 3_500, {}],
    ['back without cash', RETURNED, 0, { collected: 0 }],
    ['back, 500 paid', PAID_ON_RETURN, 500, { collected: 500 }],
    ['an exchange that came back, 500 paid', { ...PAID_ON_RETURN, exchangeCredit: 1_000 }, 500, { collected: 500 }],
    ['lost', LOST, 0, { collected: 0 }],
  ])('is told of an order %s', (_case, order, collected, marks) => {
    expect(orderOutcomeOf(order).collected).toBe(collected);
    expect(outcomeMarksOf(order)).toEqual(marks);
  });

  it('names what staff recorded, and nothing where nobody did', () => {
    expect(orderOutcomeOf(PARTLY).acceptance).toEqual({ acceptanceId: '77', kind: 'partly-accepted', cash: 2_500 });
    expect(orderOutcomeOf(PAID_ON_RETURN).acceptance).toEqual({
      ...{ acceptanceId: '78', kind: 'paid-on-return', cash: 500 },
    });
    expect(orderOutcomeOf({ ...PAID_ON_RETURN, returnedCash: 0 }).acceptance).toEqual({
      ...{ acceptanceId: '78', kind: 'back-unpaid', cash: 0 },
    });
    expect(orderOutcomeOf({ ...DELIVERED, acceptanceId: '79' }).acceptance).toEqual({
      ...{ acceptanceId: '79', kind: 'kept-everything', cash: 3_500 },
    });
    expect(orderOutcomeOf(DELIVERED).acceptance).toBeNull();
  });

  it.each<[string, Facts, boolean]>([
    ['delivered', DELIVERED, true],
    ['marked Delivered by an administrator', { ...PLACED, status: 'Delivered' }, true],
    [
      'marked Delivered while its parcel travels',
      { ...PLACED, status: 'Delivered', trackingStatus: 'in-transit' },
      false,
    ],
    ['back undelivered', RETURNED, true],
    ['on its way', PLACED, false],
    ['lost', LOST, false],
    ['back after its delivery', { ...DELIVERED, returnedAt: AT }, false],
    ['moved to Returned without a parcel', { ...PLACED, status: 'Returned' }, false],
  ])('says whether staff can record it: %s', (_case, order, takesAcceptance) => {
    expect(orderOutcomeOf(order).takesAcceptance).toBe(takesAcceptance);
  });
});
