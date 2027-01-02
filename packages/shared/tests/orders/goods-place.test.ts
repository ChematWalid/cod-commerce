import { describe, expect, it } from 'vitest';
import { type GoodsFacts, goodsPlaceOf } from '../../src';

const AT = new Date('2026-12-23T10:00:00Z');

describe('where the goods of an order are', () => {
  it.each<[string, Partial<GoodsFacts>, string]>([
    ['a Confirmed order', {}, 'away'],
    ['a Shipped order', { status: 'Shipped' }, 'away'],
    ['a Delivered order', { status: 'Delivered' }, 'delivered'],
    ['a Confirmed order whose parcel was delivered', { deliveredAt: AT }, 'delivered'],
    ['a Returned order', { status: 'Returned' }, 'back'],
    ['a Confirmed order whose parcel came back', { returnedAt: AT }, 'back'],
    ['an order delivered by hand whose parcel came back', { status: 'Delivered', returnedAt: AT }, 'back'],
    [
      'an order returned by hand whose parcel was delivered (R18)',
      { status: 'Returned', deliveredAt: AT },
      'delivered',
    ],
    ['a Returned order whose parcel is lost', { status: 'Returned', lostAt: AT }, 'lost'],
    ['a Cancelled order whose parcel is lost', { status: 'Cancelled', lostAt: AT }, 'lost'],
    ['a parcel delivered, then brought back', { deliveredAt: AT, returnedAt: AT }, 'back'],
  ])('reads %s', (_case, facts, place) => {
    expect(goodsPlaceOf({ status: 'Confirmed', deliveredAt: null, returnedAt: null, lostAt: null, ...facts })).toBe(
      place,
    );
  });
});
