import type { CodOrderProjector, ReadModelScope } from '@cod/plugin-order-intake';
import type { EntityHydrator, Order, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import type { TypeOrmOrderEventStore } from '../../infrastructure/order-event.repository';
import type { OrderMove } from '../../infrastructure/vendure/order-move-projection';
import { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';

const ctx = {} as RequestContext;
const order = { id: 42 } as Order;
const move: OrderMove = {
  orderId: '42',
  from: 'Pending',
  to: 'Cancelled',
  at: new Date(),
  action: { actorKind: 'staff' },
};
const SCOPE_A: ReadModelScope = { businessId: '1', storeId: '11' };
const SCOPE_B: ReadModelScope = { businessId: '1', storeId: '12' };

function fakes(scopes: (ReadModelScope | null)[], projected: { from: string; statusChanged: boolean }) {
  const hydrator = { hydrate: vi.fn().mockResolvedValue({ channels: scopes.map((_, id) => ({ id })) }) };
  const projector = {
    scopeOfOrderChannel: vi.fn((_ctx: unknown, id: number) => Promise.resolve(scopes[id] ?? null)),
    project: vi
      .fn()
      .mockResolvedValue({ kind: 'projected', codOrderId: '7', storeId: '11', firstConfirm: false, ...projected }),
  };
  const events = { append: vi.fn() };
  const outbox = { add: vi.fn() };
  const recorder = new OrderMoveRecorder(
    hydrator as unknown as EntityHydrator,
    projector as unknown as CodOrderProjector,
    events as unknown as TypeOrmOrderEventStore,
    outbox,
  );
  return { recorder, events, outbox };
}

describe('OrderMoveRecorder', () => {
  it.each([
    ['the row had already left the move’s state', { from: 'Cancelled', statusChanged: true }],
    ['the row was already in the target state', { from: 'Pending', statusChanged: false }],
  ])('throws a move conflict and writes no history when %s', async (_case, projected) => {
    // Arrange
    const { recorder, events, outbox } = fakes([null, SCOPE_A], projected);

    // Act
    const attempt = recorder.record(ctx, order, move);

    // Assert
    await expect(attempt).rejects.toMatchObject({ code: ORDER_OPS_ERROR_CODES.MOVE_CONFLICT });
    expect(events.append).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
  });

  it('records the move once the row left the expected state', async () => {
    // Arrange
    const { recorder, events, outbox } = fakes([null, SCOPE_A], { from: 'Pending', statusChanged: true });

    // Act
    await recorder.record(ctx, order, move);

    // Assert
    expect(events.append).toHaveBeenCalledOnce();
    expect(outbox.add).toHaveBeenCalledTimes(2);
  });

  it('refuses an order whose channels belong to more than one store', async () => {
    // Arrange
    const { recorder, events } = fakes([SCOPE_A, null, SCOPE_B], { from: 'Pending', statusChanged: true });

    // Act
    const attempt = recorder.record(ctx, order, move);

    // Assert
    await expect(attempt).rejects.toMatchObject({ code: ORDER_OPS_ERROR_CODES.ORDER_STORE_AMBIGUOUS });
    expect(events.append).not.toHaveBeenCalled();
  });
});
