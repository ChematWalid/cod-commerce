import { describe, expect, it } from 'vitest';
import { orderDisagrees } from '../../domain/order-agreement';

describe('orderDisagrees', () => {
  it('flags only a final parcel stage the order did not follow', () => {
    expect(orderDisagrees('delivered', 'Confirmed')).toBe(true);
    expect(orderDisagrees('returned', 'Cancelled')).toBe(true);
    expect(orderDisagrees('delivered', 'Delivered')).toBe(false);
    expect(orderDisagrees('in-transit', 'Confirmed')).toBe(false);
    expect(orderDisagrees(null, 'Confirmed')).toBe(false);
  });
});
