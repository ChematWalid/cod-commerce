import type { SaleableStockCheck } from '@cod/plugin-order-intake';
import type {
  Order,
  OrderService,
  OrderTransitionData,
  RequestContext,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { withOrderOpsAction } from '../../infrastructure/vendure/order-ops-action.context';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import type { OrderMoveUses } from '../../infrastructure/vendure/order-move-uses';
import { OrderOpsTransitions } from '../../infrastructure/vendure/order-ops-transitions';
import { everyLineHolds } from '../fakes/held-units';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';

const ctx = {} as RequestContext;

const held = everyLineHolds(100);

// eslint-disable-next-line max-params -- each argument is one fact of the order, most tests give one
function fakes(
  saleable = true,
  fulfilmentStates: string[] = [],
  mergedAway = false,
  exchange = false,
  parcelInDoubt = false,
) {
  const stock = { createReleasesForOrderLines: vi.fn(), createAllocationsForOrderLines: vi.fn() };
  const check = { isSaleable: vi.fn().mockResolvedValue(saleable), lockStockOf: vi.fn() };
  const orders = { getOrderFulfillments: vi.fn().mockResolvedValue(fulfilmentStates.map((state) => ({ state }))) };
  const recorder = {
    record: vi.fn(),
    isMergedAway: vi.fn().mockResolvedValue(mergedAway),
    isExchange: vi.fn().mockResolvedValue(exchange),
    hasParcelInDoubt: vi.fn().mockResolvedValue(parcelInDoubt),
  };
  const steps: string[] = [];
  stock.createReleasesForOrderLines.mockImplementation(() => steps.push('stock'));
  const uses = { move: vi.fn((_ctx: unknown, _order: unknown, effect: string) => steps.push(`uses:${effect}`)) };
  const query = { select: () => query, setLock: () => query, where: () => query, getOne: () => steps.push('row') };
  const connection = {
    getRepository: () => ({ createQueryBuilder: () => query, query: held }),
  };
  const { signals, recorded } = recordingSignals();
  const transitions = new OrderOpsTransitions(
    stock as unknown as StockMovementService,
    check as unknown as SaleableStockCheck,
    orders as unknown as OrderService,
    recorder as unknown as OrderMoveRecorder,
    uses as unknown as OrderMoveUses,
    connection as unknown as TransactionalConnection,
    signals,
  );
  return { stock, check, recorder, uses, steps, recorded, transitions };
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

  it('refuses to restore an order merged into another, whoever moves it, before any stock check (D4810)', async () => {
    // Arrange
    const { transitions, check } = fakes(true, [], true);

    // Act
    const refusal = await transitions.refusalOf('Cancelled', 'Pending', dataOf(1));

    // Assert
    expect(refusal).toBe(ORDER_OPS_ERROR_CODES.ORDER_MERGE_RESTORE_REFUSED);
    expect(check.isSaleable).not.toHaveBeenCalled();
  });

  it('refuses to restore an exchange, whoever moves it (D5317)', async () => {
    // Arrange
    const { transitions } = fakes(true, [], false, true);

    // Act
    const refusal = await transitions.refusalOf('Cancelled', 'Pending', dataOf(1));

    // Assert
    expect(refusal).toBe(ORDER_OPS_ERROR_CODES.EXCHANGE_RESTORE_REFUSED);
  });

  it('lets a restore through without a stock check: its effects check the units after the counters (D4968)', async () => {
    // Arrange
    const { transitions, check } = fakes(false);

    // Act
    const refusal = await transitions.refusalOf('Cancelled', 'Pending', dataOf(1, 2));

    // Assert
    expect(refusal).toBeUndefined();
    expect(check.isSaleable).not.toHaveBeenCalled();
  });

  it.each([
    ['Confirmed', 'Cancelled', ['Pending']],
    ['Confirmed', 'Pending', ['Pending']],
    ['Confirmed', 'Cancelled', []],
  ] as const)('refuses %s to %s while a parcel is in doubt, with shipments %j', async (from, to, shipments) => {
    // Arrange
    const { transitions } = fakes(true, [...shipments], false, false, true);

    // Act
    const refusal = await transitions.refusalOf(from, to, dataOf(2));

    // Assert
    expect(refusal).toBe(ORDER_OPS_ERROR_CODES.PARCEL_IN_DOUBT);
  });

  it.each([
    [['Cancelled'], ORDER_OPS_ERROR_CODES.SHIPMENT_MISSING],
    [['Cancelled', 'Shipped'], undefined],
  ])('answers a return of a shipped order whose shipments are %j with %s', async (shipments, expected) => {
    // Arrange
    const { transitions } = fakes(true, shipments);

    // Act
    const refusal = await transitions.refusalOf('Shipped', 'Returned', dataOf(2));

    // Assert
    expect(refusal).toBe(expected);
  });

  it.each([
    ['Confirmed', 'Cancelled'],
    ['Confirmed', 'Pending'],
  ] as const)('refuses %s to %s while a fulfilment holds the units', async (from, to) => {
    // Arrange
    const { transitions } = fakes(true, ['Cancelled', 'Pending']);

    // Act
    const refusal = await transitions.refusalOf(from, to, dataOf(2));

    // Assert
    expect(refusal).toBe(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
  });

  it.each(['Delivered', 'Returned'] as const)(
    'takes a %s order back to Shipped only for the correction of its parcel',
    async (from) => {
      const { transitions } = fakes();
      const actor = { orderId: '42', actorKind: 'staff', actorId: 7 } as const;
      const ask = () => transitions.refusalOf(from, 'Shipped', dataOf(2));

      expect(await ask()).toBe(ORDER_OPS_ERROR_CODES.ORDER_ENDED);
      expect(await withOrderOpsAction(actor, ask)).toBe(ORDER_OPS_ERROR_CODES.ORDER_ENDED);
      expect(await withOrderOpsAction({ ...actor, orderId: '41', reopensEnded: true }, ask)).toBe(
        ORDER_OPS_ERROR_CODES.ORDER_ENDED,
      );
      expect(await withOrderOpsAction({ ...actor, reopensEnded: true }, ask)).toBeUndefined();
    },
  );

  it('lets a cancel through once every fulfilment is cancelled', async () => {
    // Arrange
    const { transitions } = fakes(true, ['Cancelled']);

    // Act
    const refusal = await transitions.refusalOf('Confirmed', 'Cancelled', dataOf(2));

    // Assert
    expect(refusal).toBeUndefined();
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

  it("moves the offer uses with the stock, before it, as intake's lock order (D4900)", async () => {
    // Arrange
    const { transitions, uses, steps } = fakes();

    // Act
    await transitions.afterMove('Pending', 'Cancelled', dataOf(1));
    await transitions.afterMove('Cancelled', 'Pending', dataOf(1));
    await transitions.afterMove('Pending', 'Confirmed', dataOf(1));

    // Assert
    expect(steps.slice(0, 3)).toEqual(['row', 'uses:release', 'stock']);
    expect(uses.move.mock.calls.map(([, , effect]) => effect)).toEqual(['release', 'allocate', 'none']);
  });

  it('refuses a restore out of stock after the order row and the counters, allocates nothing and counts it', async () => {
    // Arrange
    const { transitions, stock, recorder, steps, recorded } = fakes(false);

    // Act
    const attempt = transitions.afterMove('Cancelled', 'Pending', dataOf(2));

    // Assert
    await expect(attempt).rejects.toThrow(new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK));
    expect(steps).toEqual(['row', 'uses:allocate']);
    expect(stock.createAllocationsForOrderLines).not.toHaveBeenCalled();
    expect(recorder.record).not.toHaveBeenCalled();
    expect(countsOf(recorded, M.restoresRefused)).toEqual([
      [{ reason: ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK }, 1],
    ]);
  });

  it('counts a restore refused at an offer limit and rethrows it', async () => {
    // Arrange
    const { transitions, uses, recorded } = fakes();
    uses.move.mockRejectedValue(new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.RESTORE_OFFER_LIMIT));

    // Act
    const attempt = transitions.afterMove('Cancelled', 'Pending', dataOf(2));

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(OrderMoveRefusedError);
    expect(countsOf(recorded, M.restoresRefused)).toEqual([[{ reason: ORDER_OPS_ERROR_CODES.RESTORE_OFFER_LIMIT }, 1]]);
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

  it('records the action a use case set around the transition of that order', async () => {
    // Arrange
    const { transitions, recorder } = fakes();
    const action = { orderId: '42', actorKind: 'staff' as const, actorId: 7, scheduledAt: new Date('2026-12-05') };

    // Act
    await withOrderOpsAction(action, () => transitions.afterMove('Pending', 'Scheduled', dataOf(1)));

    // Assert
    expect(recorder.record).toHaveBeenCalledWith(ctx, expect.anything(), expect.objectContaining({ action }));
  });

  it("records a nested move of another order as the platform's, not with the outer action", async () => {
    // Arrange
    const { transitions, recorder } = fakes();
    const action = { orderId: '41', actorKind: 'staff' as const, actorId: 7 };

    // Act
    await withOrderOpsAction(action, () => transitions.afterMove('Pending', 'Cancelled', dataOf(1)));

    // Assert
    expect(recorder.record).toHaveBeenCalledWith(
      ctx,
      expect.anything(),
      expect.objectContaining({ action: { actorKind: 'system' } }),
    );
  });

  it('records an administrator moving the order without a use case as staff, never with their user id', async () => {
    // Arrange
    const { transitions, recorder } = fakes();
    const data = { ...dataOf(1), ctx: { activeUserId: 9 } as unknown as RequestContext };

    // Act
    await transitions.afterMove('Pending', 'Scheduled', data);

    // Assert
    expect(recorder.record).toHaveBeenCalledWith(
      data.ctx,
      expect.anything(),
      expect.objectContaining({ action: { actorKind: 'staff', actorId: null } }),
    );
  });

  it('lets a failing record reject, so Vendure rolls the transition back', async () => {
    const { transitions, recorder } = fakes();
    recorder.record.mockRejectedValue(new Error('outbox down'));

    const attempt = transitions.afterMove('Pending', 'Confirmed', dataOf(1));

    await expect(attempt).rejects.toThrow('outbox down');
  });
});
