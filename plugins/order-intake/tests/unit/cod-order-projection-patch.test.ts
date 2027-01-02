import { describe, expect, it } from 'vitest';
import { type CodOrderEditItem, editItemOf } from '../../domain/rows';
import { projectionPatchOf } from '../../infrastructure/cod-order.projector';

const AT = new Date('2026-12-04T09:00:00.000Z');
const EARLIER = new Date('2026-12-01T09:00:00.000Z');
const PENDING = { status: 'Pending' as const, confirmedAt: null, foundParcelOfOrderId: null };

describe('projection patch', () => {
  it('sets the status and its times only when the status moves', () => {
    // Act
    const moved = projectionPatchOf(PENDING, { orderId: '1', to: 'Confirmed', at: AT });
    const kept = projectionPatchOf(PENDING, { orderId: '1', to: 'Pending', at: AT });

    // Assert
    expect(moved).toEqual({ status: 'Confirmed', statusSince: AT, lastStatusAt: AT });
    expect(kept).toEqual({});
  });

  it('keeps the first confirm time', () => {
    // Act
    const first = projectionPatchOf(PENDING, { orderId: '1', to: 'Confirmed', at: AT, confirmedAt: AT });
    const second = projectionPatchOf(
      { ...PENDING, confirmedAt: EARLIER },
      { orderId: '1', to: 'Confirmed', at: AT, confirmedAt: AT },
    );

    // Assert
    expect(first).toMatchObject({ confirmedAt: AT });
    expect(second).not.toHaveProperty('confirmedAt');
  });

  it('records no confirmation of an order made for a found parcel, which nobody confirmed', () => {
    const made = { ...PENDING, foundParcelOfOrderId: '9' };

    const patch = projectionPatchOf(made, { orderId: '1', to: 'Confirmed', at: AT, confirmedAt: AT });

    expect(patch).toEqual({ status: 'Confirmed', statusSince: AT, lastStatusAt: AT });
  });

  it('writes a cancel, clears it on null and leaves it alone when absent', () => {
    // Arrange
    const cancel = { reasonId: null, note: null, source: 'system' as const };

    // Act
    const written = projectionPatchOf(PENDING, { orderId: '1', to: 'Cancelled', at: AT, cancel });
    const cleared = projectionPatchOf(PENDING, { orderId: '1', to: 'Pending', at: AT, cancel: null });
    const absent = projectionPatchOf(PENDING, { orderId: '1', to: 'Pending', at: AT, isSpam: true });

    // Assert
    expect(written).toMatchObject({ cancelReasonId: null, cancelNote: null, cancelSource: 'system' });
    expect(cleared).toEqual({ cancelReasonId: null, cancelNote: null, cancelSource: null });
    expect(absent).toEqual({ isSpam: true });
  });
});

describe('edit item', () => {
  it('keeps the line columns only, so a wider object passed as an edited line writes nothing else', () => {
    // Arrange
    const line: CodOrderEditItem = {
      variantId: '7',
      productId: '70',
      quantity: 2,
      unitPrice: 2_500,
      totalPrice: 5_000,
      offerIds: ['41'],
      kind: 'cart',
      originalUnitPrice: 2_500,
      giftOfferId: null,
      addonOfferId: null,
      parentVariantId: null,
    };
    const wider = { ...line, storeId: '99', businessId: '2', unknown: 'x' };

    // Act
    const kept = editItemOf(wider);

    // Assert
    expect(kept).toEqual(line);
  });
});
