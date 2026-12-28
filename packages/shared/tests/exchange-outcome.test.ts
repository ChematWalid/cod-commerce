import { describe, expect, it } from 'vitest';
import { type ExchangeFacts, exchangeOutcomeOf } from '../src/returns';

const AT = new Date('2026-12-23T10:00:00Z');
const NOTHING = { deliveredAt: null, returnedAt: null, lostAt: null, dispatchedAt: null };

describe('what became of an exchange (D5322)', () => {
  it.each<[string, Partial<ExchangeFacts>, string]>([
    ['placed', {}, 'pending'],
    ['travelling', { status: 'Shipped', dispatchedAt: AT }, 'pending'],
    ['cancelled before any parcel', { status: 'Cancelled' }, 'void'],
    ['cancelled while its parcel is at a carrier', { status: 'Cancelled', dispatchedAt: AT }, 'pending'],
    ['refused', { status: 'Returned', dispatchedAt: AT, returnedAt: AT }, 'void'],
    ['returned by hand', { status: 'Returned' }, 'void'],
    ['back while its order stayed Confirmed', { status: 'Confirmed', dispatchedAt: AT, returnedAt: AT }, 'void'],
    ['lost by the carrier', { status: 'Returned', dispatchedAt: AT, lostAt: AT }, 'void'],
    ['lost while its order was cancelled', { status: 'Cancelled', dispatchedAt: AT, lostAt: AT }, 'void'],
    ['delivered', { status: 'Delivered', dispatchedAt: AT, deliveredAt: AT }, 'delivered'],
    ['delivered by hand', { status: 'Delivered' }, 'delivered'],
    [
      'delivered while its order was cancelled',
      { status: 'Cancelled', dispatchedAt: AT, deliveredAt: AT },
      'delivered',
    ],
    ['delivered, then brought back', { status: 'Delivered', deliveredAt: AT, returnedAt: AT }, 'delivered'],
  ])('reads one that is %s', (_case, facts, outcome) => {
    expect(exchangeOutcomeOf({ status: 'Pending', ...NOTHING, ...facts })).toBe(outcome);
  });
});
