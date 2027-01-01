import { describe, expect, it } from 'vitest';
import { acceptanceAsksOf, type EndedOrderFacts, takesAcceptance } from '../../src';

const AT = new Date('2026-12-20T10:00:00Z');
const PLACED: EndedOrderFacts = {
  ...{ status: 'Confirmed', deliveredAt: null, returnedAt: null, lostAt: null, trackingStatus: null },
};

describe('what staff can say of an ended order (D6621)', () => {
  it.each<[string, Partial<EndedOrderFacts>, ReturnType<typeof acceptanceAsksOf>]>([
    ['delivered', { status: 'Delivered', deliveredAt: AT }, 'kept-units'],
    ['marked Delivered by an administrator', { status: 'Delivered' }, 'kept-units'],
    ['back undelivered', { status: 'Returned', returnedAt: AT }, 'cash-only'],
    ['on its way', {}, null],
    ['lost', { status: 'Returned', lostAt: AT }, null],
    ['back after its delivery', { status: 'Delivered', deliveredAt: AT, returnedAt: AT }, null],
    ['moved to Returned without a parcel', { status: 'Returned' }, null],
  ])('%s', (_case, facts, asks) => {
    expect(acceptanceAsksOf({ ...PLACED, ...facts })).toBe(asks);
  });
});

describe('whether staff can say it now', () => {
  const DELIVERED = { status: 'Delivered', deliveredAt: AT } as const;
  const RETURNED = { status: 'Returned', returnedAt: AT } as const;

  it.each<[string, Partial<EndedOrderFacts>, boolean]>([
    ['a delivered parcel', { ...DELIVERED, trackingStatus: 'delivered' }, true],
    ['a parcel that came back', { ...RETURNED, trackingStatus: 'returned' }, true],
    ['a delivered order without a parcel', { status: 'Delivered' }, true],
    [
      'an order marked delivered while its parcel travels',
      { status: 'Delivered', trackingStatus: 'in-transit' },
      false,
    ],
    [
      'an order marked delivered while its parcel turns back',
      { status: 'Delivered', trackingStatus: 'returning' },
      false,
    ],
    ['an order marked delivered with its parcel lost', { status: 'Delivered', trackingStatus: 'lost' }, false],
    ['a lost parcel', { status: 'Returned', lostAt: AT, trackingStatus: 'lost' }, false],
    ['an order on its way', { status: 'Shipped', trackingStatus: 'in-transit' }, false],
  ])('%s', (_case, facts, takes) => {
    expect(takesAcceptance({ ...PLACED, ...facts })).toBe(takes);
  });
});
