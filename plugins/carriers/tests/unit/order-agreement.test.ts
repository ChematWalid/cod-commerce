import { describe, expect, it } from 'vitest';
import { orderDisagrees, parcelCheckOf } from '../../domain/order-agreement';

describe('orderDisagrees', () => {
  it('flags only a final parcel stage the order did not follow', () => {
    expect(orderDisagrees('delivered', 'Confirmed')).toBe(true);
    expect(orderDisagrees('returned', 'Cancelled')).toBe(true);
    expect(orderDisagrees('delivered', 'Delivered')).toBe(false);
    expect(orderDisagrees('in-transit', 'Confirmed')).toBe(false);
    expect(orderDisagrees(null, 'Confirmed')).toBe(false);
  });
});

describe('parcelCheckOf', () => {
  it.each([
    ['dispatched', 'outdated', 'amountUnsure'],
    ['dispatched', 'orderNotShipped', 'orderNotShipped'],
    ['dispatched', null, null],
    ['failed', 'outdated', null],
  ] as const)('reads a %s parcel with detail %s as %s', (state, reasonDetail, check) => {
    expect(parcelCheckOf({ state, reasonDetail })).toBe(check);
  });
});
