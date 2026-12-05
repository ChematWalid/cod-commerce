import { describe, expect, it } from 'vitest';
import { projectionPatchOf } from '../../infrastructure/cod-order.projector';

const AT = new Date('2026-12-04T09:00:00.000Z');
const EARLIER = new Date('2026-12-01T09:00:00.000Z');
const PENDING = { status: 'Pending' as const, confirmedAt: null };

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
      { status: 'Pending', confirmedAt: EARLIER },
      { orderId: '1', to: 'Confirmed', at: AT, confirmedAt: AT },
    );

    // Assert
    expect(first).toMatchObject({ confirmedAt: AT });
    expect(second).not.toHaveProperty('confirmedAt');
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
