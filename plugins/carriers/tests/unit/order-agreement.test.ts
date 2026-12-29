import type { TrackingStatus } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { orderDisagrees, parcelCheckOf } from '../../domain/order-agreement';

describe('orderDisagrees', () => {
  it('flags only a final parcel stage the order did not follow', () => {
    const at = (trackingStatus: TrackingStatus | null) => ({ trackingStatus, disputedAt: null });
    expect(orderDisagrees(at('delivered'), 'Confirmed')).toBe(true);
    expect(orderDisagrees(at('returned'), 'Cancelled')).toBe(true);
    expect(orderDisagrees(at('lost'), 'Shipped')).toBe(true);
    expect(orderDisagrees(at('lost'), 'Returned')).toBe(false);
    expect(orderDisagrees(at('lost'), 'Cancelled')).toBe(false);
    expect(orderDisagrees(at('delivered'), 'Delivered')).toBe(false);
    expect(orderDisagrees(at('in-transit'), 'Confirmed')).toBe(false);
    expect(orderDisagrees(at(null), 'Confirmed')).toBe(false);
  });

  it('flags a parcel the carrier says ended otherwise than a member said (D5126)', () => {
    expect(orderDisagrees({ trackingStatus: 'delivered', disputedAt: new Date() }, 'Delivered')).toBe(true);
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
