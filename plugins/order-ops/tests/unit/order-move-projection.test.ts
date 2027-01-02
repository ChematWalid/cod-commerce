import { describe, expect, it } from 'vitest';
import { type OrderMove, projectionOf, statusEventOf } from '../../infrastructure/vendure/order-move-projection';
import { orderStatusEvents } from '../../infrastructure/order-status.outbox';

const AT = new Date('2026-12-04T10:00:00.000Z');
const moveOf = (overrides: Partial<OrderMove>): OrderMove => ({
  orderId: '17',
  from: 'Pending',
  to: 'Confirmed',
  at: AT,
  action: { actorKind: 'system' },
  ...overrides,
});

describe('order move projection', () => {
  it('records "no reason given" by whoever acted when a cancel names none', () => {
    // Act
    const projection = projectionOf(moveOf({ to: 'Cancelled', action: { actorKind: 'staff', actorId: 3 } }));

    // Assert
    expect(projection).toEqual({
      orderId: '17',
      to: 'Cancelled',
      at: AT,
      customStatusId: null,
      cancel: { reasonId: null, note: null, source: 'staff' },
    });
  });

  it('clears the cancel on the restore and keeps the confirm time and ends the spam mark only on a confirm', () => {
    // Act
    const restore = projectionOf(moveOf({ from: 'Cancelled', to: 'Pending' }));
    const confirm = projectionOf(moveOf({}));

    // Assert
    expect(restore).toEqual({ orderId: '17', to: 'Pending', at: AT, customStatusId: null, cancel: null });
    expect(confirm).toEqual({
      orderId: '17',
      to: 'Confirmed',
      at: AT,
      customStatusId: null,
      confirmedAt: AT,
      isSpam: false,
    });
  });

  it('clears the custom status on every move, and the callback time on leaving Scheduled (D4126)', () => {
    // Act
    const confirm = projectionOf(moveOf({ from: 'Scheduled', to: 'Confirmed' }));
    const unschedule = projectionOf(moveOf({ from: 'Scheduled', to: 'Pending' }));
    const cancel = projectionOf(moveOf({ from: 'Scheduled', to: 'Cancelled' }));
    const fromPending = projectionOf(moveOf({}));

    // Assert
    expect(confirm).toMatchObject({ customStatusId: null, scheduledAt: null });
    expect(unschedule).toMatchObject({ customStatusId: null, scheduledAt: null });
    expect(cancel).toMatchObject({ customStatusId: null, scheduledAt: null });
    expect(fromPending).not.toHaveProperty('scheduledAt');
  });

  it('writes the callback time the action names', () => {
    // Arrange
    const scheduledAt = new Date('2026-12-05T09:00:00.000Z');

    // Act
    const projection = projectionOf(moveOf({ to: 'Scheduled', action: { actorKind: 'staff', scheduledAt } }));
    const event = statusEventOf(moveOf({ to: 'Scheduled', action: { actorKind: 'staff', scheduledAt } }), '901', '5');

    // Assert
    expect(projection).toMatchObject({ scheduledAt, customStatusId: null });
    expect(event).toEqual({
      storeId: '5',
      codOrderId: '901',
      kind: 'status',
      from: 'Pending',
      to: 'Scheduled',
      actorId: null,
      actorKind: 'staff',
      payload: { scheduledAt: '2026-12-05T09:00:00.000Z' },
      occurredAt: AT,
    });
  });

  it('builds outbox events with contract-checked payloads', () => {
    // Act
    const events = orderStatusEvents({
      ...moveOf({}),
      codOrderId: '901',
      storeId: '5',
      actorKind: 'staff',
      firstConfirm: true,
    });

    // Assert
    expect(events).toEqual([
      {
        topic: 'order.status_changed',
        aggregateId: '901',
        storeId: '5',
        payload: {
          orderId: '17',
          codOrderId: '901',
          storeId: '5',
          from: 'Pending',
          to: 'Confirmed',
          at: AT.toISOString(),
          actorKind: 'staff',
        },
      },
      {
        topic: 'order.confirmed',
        aggregateId: '901',
        storeId: '5',
        payload: { orderId: '17', codOrderId: '901', storeId: '5', confirmedAt: AT.toISOString() },
      },
    ]);
  });

  it('refuses to build an event whose payload breaks the contract', () => {
    // Act
    const build = () =>
      orderStatusEvents({
        ...moveOf({}),
        codOrderId: 'not-an-id',
        storeId: '5',
        actorKind: 'staff',
        firstConfirm: false,
      });

    // Assert
    expect(build).toThrow();
  });
});
