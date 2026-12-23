import { OutboxService } from '@cod/plugin-platform-outbox';
import { COD_ORDER_STATES, ORDER_TRANSITIONS } from '@cod/shared';
import {
  isGraphQlErrorResult,
  type Order,
  OrderService,
  type OrderState,
  OrderStateMachine,
  type OrderStateTransitionError,
} from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from '../../../order-intake/tests/integration/order-intake-http-kit';
import {
  aStockLocation,
  aTrackedVariant,
  storeContext,
} from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import { orderProcessKit, orderProcessSuite } from './order-process-kit';

const suite = orderProcessSuite(961, 'test-order-ops-process');
const kit = orderProcessKit(suite);
const VENDURE_STATES: readonly string[] = [
  'Created',
  'Draft',
  'AddingItems',
  'ArrangingPayment',
  'PaymentAuthorized',
  'PaymentSettled',
  'Modifying',
  'ArrangingAdditionalPayment',
];

const refusalOf = (result: Order | OrderStateTransitionError): string | undefined =>
  isGraphQlErrorResult(result) ? result.transitionError : undefined;

const sorted = (states: readonly string[]): string[] => [...states].sort();

describe('the merged COD order process (ADR 0009 §1, D4111)', () => {
  const nextOf = (state: string): string[] =>
    suite.app.get(OrderStateMachine).getNextStates({ state } as Order) as string[];

  it('offers every COD state exactly the moves of the shared transition table', () => {
    // Assert
    for (const state of COD_ORDER_STATES) {
      // An undispatch alone takes a Shipped order back (P5.S2): the shared table drives the actions, which never do.
      const undispatch = state === 'Shipped' ? ['Confirmed'] : [];
      expect(sorted(nextOf(state)), state).toEqual(sorted([...ORDER_TRANSITIONS[state], ...undispatch]));
    }
  });

  it('leaves an authorized payment only the placement, and repeats no state anywhere', () => {
    // Assert
    expect(nextOf('PaymentAuthorized')).toEqual(['Pending']);
    for (const state of [...COD_ORDER_STATES, ...VENDURE_STATES])
      expect(new Set(nextOf(state)).size, state).toBe(nextOf(state).length);
  });

  it('refuses delivered to pending and shipped to cancelled', () => {
    // Act
    const machine = suite.app.get(OrderStateMachine);

    // Assert
    expect(machine.canTransition('Delivered', 'Pending')).toBe(false);
    expect(machine.canTransition('Shipped', 'Cancelled')).toBe(false);
    expect(machine.canTransition('Cancelled', 'Pending')).toBe(true);
  });
});

describe('order-ops process hooks (D4107, D4109, D4112)', () => {
  const store = () => suite.fixtures.a.stores[0];
  let variantId: string;

  beforeAll(async () => {
    await aStockLocation(suite.app, store());
    variantId = await aTrackedVariant(suite.app, store(), 'Hooked kaftan', { listPrice: 2_500, stockOnHand: 10 });
  });

  it('leaves placement to intake: one order, no timeline row, no status event', async () => {
    // Act
    const order = await kit.place(store(), variantId, 2);

    // Assert
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
    expect(await kit.eventsOf(order.codOrderId)).toEqual([]);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed']);
  });

  it('releases the stock once on cancel, takes it again on restore, and releases it once more', async () => {
    // Arrange
    const before = await kit.stockOf(variantId);
    const order = await kit.place(store(), variantId, 2);
    const cancel = { reasonId: null, note: 'buyer unreachable', source: 'staff' as const };

    // Act
    await kit.move(store(), order.orderId, 'Cancelled', { actorKind: 'staff', actorId: 1, cancel });
    const cancelled = await kit.stockOf(variantId);
    const cancelledRow = await kit.rowOf(order.codOrderId);
    await kit.move(store(), order.orderId, 'Pending', { actorKind: 'staff', actorId: 1 });
    const restored = await kit.stockOf(variantId);
    await kit.move(store(), order.orderId, 'Cancelled');

    // Assert
    expect(cancelled.allocated).toBe(before.allocated);
    expect(cancelledRow).toMatchObject({ status: 'Cancelled', cancelNote: 'buyer unreachable', cancelSource: 'staff' });
    expect(restored.allocated).toBe(before.allocated + 2);
    expect(await kit.stockOf(variantId)).toEqual(before);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Cancelled', cancelSource: 'system' });
    expect(await kit.eventsOf(order.codOrderId)).toEqual([
      'Pending>Cancelled/staff',
      'Cancelled>Pending/staff',
      'Pending>Cancelled/system',
    ]);
    expect(await kit.topicsOf(order.codOrderId)).toEqual([
      'order.placed',
      'order.status_changed',
      'order.canceled',
      'order.status_changed',
      'order.restored',
      'order.status_changed',
      'order.canceled',
    ]);
  });

  it('writes order.confirmed on the first confirm only and keeps its time', async () => {
    // Arrange
    const order = await kit.place(store(), variantId);

    // Act
    await kit.move(store(), order.orderId, 'Confirmed');
    const first = (await kit.rowOf(order.codOrderId))['confirmedAt'];
    await kit.move(store(), order.orderId, 'Pending');
    await kit.move(store(), order.orderId, 'Confirmed');

    // Assert
    expect(first).toBeInstanceOf(Date);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed', confirmedAt: first });
    expect(await kit.topicsOf(order.codOrderId)).toEqual([
      'order.placed',
      'order.status_changed',
      'order.confirmed',
      'order.status_changed',
      'order.status_changed',
    ]);
  });

  it('refuses to restore an order Vendure cancelled itself, and releases nothing twice', async () => {
    // Arrange
    const before = await kit.stockOf(variantId);
    const order = await kit.place(store(), variantId, 3);
    const ctx = await storeContext(suite.app, store(), 'admin');
    await suite.app.get(OrderService).cancelOrder(ctx, { orderId: order.orderId });
    const afterNativeCancel = await kit.stockOf(variantId);

    // Act
    const refused = await kit.move(store(), order.orderId, 'Pending');

    // Assert
    expect(afterNativeCancel).toEqual(before);
    expect(refusalOf(refused)).toBe(ORDER_OPS_ERROR_CODES.RESTORE_LINES_CANCELLED);
    expect(await kit.stockOf(variantId)).toEqual(before);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Cancelled/system']);
  });

  it('refuses a restore once the stock was sold (RESTORE_OUT_OF_STOCK) and leaves the order cancelled', async () => {
    // Arrange
    const lastUnit = await aTrackedVariant(suite.app, store(), 'Last kaftan', { listPrice: 2_500, stockOnHand: 1 });
    const first = await kit.place(store(), lastUnit);
    await kit.move(store(), first.orderId, 'Cancelled');
    await kit.place(store(), lastUnit);
    const sold = await kit.stockOf(lastUnit);

    // Act
    const refused = kit.move(store(), first.orderId, 'Pending');

    // Assert: the effects refuse it after the counters (D4968), and the transition rolls back.
    await expect(refused).rejects.toThrow(new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.RESTORE_OUT_OF_STOCK));
    expect(await kit.stockOf(lastUnit)).toEqual(sold);
    expect(await kit.rowOf(first.codOrderId)).toMatchObject({ status: 'Cancelled' });
  });

  it('refuses pending to shipped and records nothing', async () => {
    // Arrange
    const order = await kit.place(store(), variantId);

    // Act
    const refused = await kit.move(store(), order.orderId, 'Shipped');

    // Assert
    expect(refusalOf(refused)).toBeDefined();
    expect(await kit.eventsOf(order.codOrderId)).toEqual([]);
  });

  it('projects a superadmin transitionOrderToState through the order channel', async () => {
    // Arrange
    const order = await kit.place(store(), variantId);

    // Act
    const answer = await kit.moveAsSuperAdmin(order.orderId, 'Scheduled');

    // Assert
    expect(answer).toEqual({ __typename: 'Order', state: 'Scheduled' });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Scheduled', scheduledAt: null });
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Scheduled/staff']);
  });

  it('refuses to cancel or un-confirm an order a fulfilment holds, and moves no stock', async () => {
    // Arrange
    const order = await kit.place(store(), variantId, 2);
    await kit.move(store(), order.orderId, 'Confirmed');
    await kit.fulfil(store(), order.orderId);
    const before = await kit.stockOf(variantId);

    // Act
    const cancel = await kit.move(store(), order.orderId, 'Cancelled');
    const unconfirm = await kit.move(store(), order.orderId, 'Pending');

    // Assert
    expect(refusalOf(cancel)).toBe(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
    expect(refusalOf(unconfirm)).toBe(ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST);
    expect(await kit.stockOf(variantId)).toEqual(before);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
  });

  it('lets one of two concurrent cancels through: stock released once, one timeline row, one set of events', async () => {
    // Arrange
    const order = await kit.place(store(), variantId, 2);
    const before = await kit.stockOf(variantId);

    // Act
    const results = await Promise.allSettled([
      kit.move(store(), order.orderId, 'Cancelled'),
      kit.move(store(), order.orderId, 'Cancelled'),
    ]);

    // Assert
    const moved = results.filter((result) => result.status === 'fulfilled' && refusalOf(result.value) === undefined);
    expect(moved).toHaveLength(1);
    expect(await kit.stockOf(variantId)).toEqual({ ...before, allocated: before.allocated - 2 });
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Cancelled/system']);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.status_changed', 'order.canceled']);
  });

  it('rolls the whole move back when its outbox write fails', async () => {
    // Arrange
    const order = await kit.place(store(), variantId, 2);
    const before = await kit.stockOf(variantId);
    const failing = vi.spyOn(suite.app.get(OutboxService), 'add').mockRejectedValueOnce(new Error('outbox down'));

    // Act
    const attempt = kit.move(store(), order.orderId, 'Cancelled');

    // Assert
    await expect(attempt).rejects.toThrow('outbox down');
    failing.mockRestore();
    const ctx = await storeContext(suite.app, store(), 'admin');
    expect((await suite.app.get(OrderService).findOne(ctx, order.orderId))?.state).toBe('Pending' satisfies OrderState);
    expect(await kit.stockOf(variantId)).toEqual(before);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
    expect(await kit.eventsOf(order.codOrderId)).toEqual([]);
  });

  it('keeps the status counts equal to the rows after every move above', async () => {
    // Act
    const { counted, actual } = await kit.countsOf(store());

    // Assert
    expect(counted).toEqual(actual);
    expect(await sql(suite.app, 'SELECT 1 FROM order_event WHERE "storeId" <> $1', [store().id])).toEqual([]);
  });
});
