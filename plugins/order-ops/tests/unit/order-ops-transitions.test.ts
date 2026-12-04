import type { SaleableStockCheck } from '@cod/plugin-order-intake';
import type { Order, OrderTransitionData, RequestContext, StockMovementService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { withOrderOpsAction } from '../../infrastructure/vendure/order-ops-action.context';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import { OrderOpsTransitions } from '../../infrastructure/vendure/order-ops-transitions';

const ctx = {} as RequestContext;

function fakes(saleable = true) {
  const stock = { createReleasesForOrderLines: vi.fn(), createAllocationsForOrderLines: vi.fn() };
  const check = { isSaleable: vi.fn().mockResolvedValue(saleable) };
  const recorder = { record: vi.fn() };
  const transitions = new OrderOpsTransitions(
    stock as unknown as StockMovementService,
    check as unknown as SaleableStockCheck,
    recorder as unknown as OrderMoveRecorder,
  );
  return { stock, check, recorder, transitions };
}

const dataOf = (...quantities: number[]): OrderTransitionData => ({
  ctx,
  order: { id: 42, lines: quantities.map((quantity, index) => ({ id: index + 1, quantity })) } as unknown as Order,
});

describe('order-ops transition guard', () => {
  it('lets every move but the restore through unchecked', async () => {
    // Arrange
    const { transitions, check } = fakes(false);

    // Act
    const refusal = await transitions.refusalOf('Pending', 'Cancelled', dataOf(2));

    // Assert
    expect(refusal).toBeUndefined();
    expect(check.isSaleable).not.toHaveBeenCalled();
  });

  it('refuses to restore an order whose lines Vendure cancelled', async () => {
    // Arrange
    const { transitions } = fakes();

    // Act
    const refusal = await transitions.refusalOf('Cancelled', 'Pending', dataOf(0, 0));

    // Assert
    expect(refusal).toBe(ORDER_OPS_ERROR_CODES.RESTORE_LINES_CANCELLED);
  });

  it.each([
    [true, undefined],
    [false, ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK],
  ])('a restore with saleable stock %s answers %s', async (saleable, expected) => {
    // Arrange
    const { transitions } = fakes(saleable);

    // Act
    const refusal = await transitions.refusalOf('Cancelled', 'Pending', dataOf(1, 2));

    // Assert
    expect(refusal).toBe(expected);
  });
});

describe('order-ops transition effects', () => {
  it('leaves placement to intake (D4107)', async () => {
    // Arrange
    const { transitions, stock, recorder } = fakes();

    // Act
    await transitions.afterMove('PaymentAuthorized', 'Pending', dataOf(1));
    await transitions.afterMove('ArrangingPayment', 'PaymentAuthorized', dataOf(1));

    // Assert
    expect(stock.createAllocationsForOrderLines).not.toHaveBeenCalled();
    expect(recorder.record).not.toHaveBeenCalled();
  });

  it('releases only the lines that still hold units on cancel, and records the move', async () => {
    // Arrange
    const { transitions, stock, recorder } = fakes();

    // Act
    await transitions.afterMove('Confirmed', 'Cancelled', dataOf(0, 3));

    // Assert
    expect(stock.createReleasesForOrderLines).toHaveBeenCalledWith(ctx, [{ orderLineId: 2, quantity: 3 }]);
    expect(recorder.record).toHaveBeenCalledWith(
      ctx,
      expect.anything(),
      expect.objectContaining({ orderId: '42', from: 'Confirmed', to: 'Cancelled', action: { actorKind: 'system' } }),
    );
  });

  it('releases nothing after a Vendure-native cancel, and re-allocates on restore', async () => {
    // Arrange
    const { transitions, stock } = fakes();

    // Act
    await transitions.afterMove('Pending', 'Cancelled', dataOf(0, 0));
    await transitions.afterMove('Cancelled', 'Pending', dataOf(2));

    // Assert
    expect(stock.createReleasesForOrderLines).not.toHaveBeenCalled();
    expect(stock.createAllocationsForOrderLines).toHaveBeenCalledWith(ctx, [{ orderLineId: 1, quantity: 2 }]);
  });

  it('records the action a use case set around the transition', async () => {
    // Arrange
    const { transitions, recorder } = fakes();
    const action = { actorKind: 'staff' as const, actorId: 7, scheduledAt: new Date('2026-12-05T09:00:00Z') };

    // Act
    await withOrderOpsAction(action, () => transitions.afterMove('Pending', 'Scheduled', dataOf(1)));

    // Assert
    expect(recorder.record).toHaveBeenCalledWith(ctx, expect.anything(), expect.objectContaining({ action }));
  });

  it('lets a failing record reject, so Vendure rolls the transition back', async () => {
    // Arrange
    const { transitions, recorder } = fakes();
    recorder.record.mockRejectedValue(new Error('outbox down'));

    // Act
    const attempt = transitions.afterMove('Pending', 'Confirmed', dataOf(1));

    // Assert
    await expect(attempt).rejects.toThrow('outbox down');
  });
});
