import { describe, expect, it } from 'vitest';
import { atCarrierOf, type SentGoods } from '../../domain/at-carrier';

const AT = new Date('2026-12-28T10:00:00Z');
const IN_TRANSIT: SentGoods = {
  status: 'Shipped',
  deliveredAt: null,
  returnedAt: null,
  isCounted: true,
  outQty: 4,
  lostQty: 0,
  restockedQty: 0,
  damagedQty: 0,
  writtenOffQty: 0,
  missingInParcelQty: 0,
};
const DELIVERED = { status: 'Delivered', deliveredAt: AT } as const;
const RETURNED = { status: 'Returned', returnedAt: AT } as const;

describe('the units of an order that are at a carrier', () => {
  it.each<[string, Partial<SentGoods>, number]>([
    ['in transit', {}, 4],
    ['in transit, never counted', { isCounted: false }, 0],
    ['delivered', DELIVERED, 0],
    ['delivered, the order still Shipped', { deliveredAt: AT }, 0],
    ['undispatched before the journal heard of it', { status: 'Confirmed' }, 0],
    ['cancelled, and its goods counted back when the parcel came', { status: 'Cancelled', restockedQty: 1 }, 0],
    ['on their way back, no return processed', RETURNED, 4],
    ['returned: 2 restocked, 1 damaged, 1 missing', { ...RETURNED, restockedQty: 2, damagedQty: 1 }, 1],
    ['returned, the missing one written off', { ...RETURNED, restockedQty: 2, damagedQty: 1, writtenOffQty: 1 }, 0],
    ['lost', { ...RETURNED, returnedAt: null, lostQty: 4 }, 0],
    ['delivered, one missing in the parcel that brought them back', { ...DELIVERED, missingInParcelQty: 1 }, 1],
    ['delivered, one the buyer never handed over', { ...DELIVERED, restockedQty: 3 }, 0],
  ])('%s', (_case, facts, units) => {
    expect(atCarrierOf({ ...IN_TRANSIT, ...facts })).toBe(units);
  });

  it('is the same for several orders alike, added up before or after', () => {
    const one = { ...IN_TRANSIT, ...RETURNED, restockedQty: 1 };
    const both = { ...one, outQty: 8, restockedQty: 2 };

    expect(atCarrierOf(both)).toBe(atCarrierOf(one) + atCarrierOf(one));
  });
});
