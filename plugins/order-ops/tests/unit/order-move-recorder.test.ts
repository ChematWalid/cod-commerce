import type { CodOrderProjector, CodOrderReader, ReadModelScope } from '@cod/plugin-order-intake';
import type { EntityHydrator, Order, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import type { TypeOrmOrderEventStore } from '../../infrastructure/order-event.repository';
import type { OrderMove } from '../../infrastructure/vendure/order-move-projection';
import type { RegisteredLiveParcels } from '../../infrastructure/live-parcel.registry';
import { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';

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

const recording = recordingSignals();

function fakes(
  scopes: (ReadModelScope | null)[],
  projected: { from: string; statusChanged: boolean } = { from: 'Pending', statusChanged: true },
) {
  const hydrator = { hydrate: vi.fn().mockResolvedValue({ channels: scopes.map((_, id) => ({ id })) }) };
  const projector = {
    scopeOfOrderChannel: vi.fn((_ctx: unknown, id: number) => Promise.resolve(scopes[id] ?? null)),
    project: vi
      .fn()
      .mockResolvedValue({ kind: 'projected', codOrderId: '7', storeId: '11', firstConfirm: false, ...projected }),
  };
  const events = { append: vi.fn(), isMergedAway: vi.fn().mockResolvedValue(true) };
  const outbox = { add: vi.fn() };
  const reader = { idOfOrder: vi.fn().mockResolvedValue('7'), isExchange: vi.fn().mockResolvedValue(true) };
  const parcels = { hasInDoubt: vi.fn().mockResolvedValue(true), hasUnsettled: vi.fn().mockResolvedValue(true) };
  const recorder = new OrderMoveRecorder(
    hydrator as unknown as EntityHydrator,
    projector as unknown as CodOrderProjector,
    events as unknown as TypeOrmOrderEventStore,
    outbox,
    recording.signals,
    reader as unknown as CodOrderReader,
    parcels as unknown as RegisteredLiveParcels,
  );
  return { recorder, events, outbox, reader, parcels };
}

describe('OrderMoveRecorder', () => {
  it("reads the merge link row of the order's own row, and sees no merge for an order on no store", async () => {
    // Arrange
    const onStore = fakes([null, SCOPE_A]);
    const offStore = fakes([null]);

    // Act
    const merged = await onStore.recorder.isMergedAway(ctx, order);
    const unknown = await offStore.recorder.isMergedAway(ctx, order);

    // Assert
    expect([merged, unknown]).toEqual([true, false]);
    expect(onStore.reader.idOfOrder).toHaveBeenCalledWith(expect.objectContaining({ businessId: '1' }), '42');
    expect(onStore.events.isMergedAway).toHaveBeenCalledWith(expect.anything(), '7');
    expect(offStore.events.isMergedAway).not.toHaveBeenCalled();
  });

  it("reads whether a parcel of the store's order is in doubt, and sees none for an order on no store", async () => {
    // Arrange
    const onStore = fakes([SCOPE_A]);
    const offStore = fakes([null]);

    // Act
    const answers = [
      await onStore.recorder.hasParcelInDoubt(ctx, order),
      await offStore.recorder.hasParcelInDoubt(ctx, order),
    ];

    // Assert
    expect(answers).toEqual([true, false]);
    expect(onStore.parcels.hasInDoubt).toHaveBeenCalledWith(expect.objectContaining({ businessId: '1' }), '7');
  });

  it("reads whether the store's order is an exchange, and sees none for an order on no store", async () => {
    // Arrange
    const onStore = fakes([SCOPE_A]);
    const offStore = fakes([null]);

    // Act
    const answers = [await onStore.recorder.isExchange(ctx, order), await offStore.recorder.isExchange(ctx, order)];

    // Assert
    expect(answers).toEqual([true, false]);
    expect(onStore.reader.isExchange).toHaveBeenCalledWith(expect.objectContaining({ businessId: '1' }), '42');
  });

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

  it('counts the recorded move by states and actor, with the cancel reason group and source', async () => {
    // Arrange
    const { recorder } = fakes([null, SCOPE_A], { from: 'Pending', statusChanged: true });
    recording.recorded.length = 0;
    const cancel = { reasonId: '5', note: null, source: 'staff' as const, reasonGroup: 'no_answer' };

    // Act
    await recorder.record(ctx, order, { ...move, action: { actorKind: 'staff', cancel } });

    // Assert
    expect(countsOf(recording.recorded, M.transitions)).toEqual([
      [{ from: 'Pending', to: 'Cancelled', actor: 'staff' }, 1],
    ]);
    expect(countsOf(recording.recorded, M.cancels)).toEqual([[{ reason_group: 'no_answer', source: 'staff' }, 1]]);
  });

  it('counts a system cancel with no reason, and nothing for a move that conflicted', async () => {
    // Arrange
    const { recorder } = fakes([null, SCOPE_A], { from: 'Pending', statusChanged: true });
    const conflicted = fakes([null, SCOPE_A], { from: 'Cancelled', statusChanged: true });
    recording.recorded.length = 0;

    // Act
    await recorder.record(ctx, order, { ...move, action: { actorKind: 'system' } });
    await conflicted.recorder.record(ctx, order, move).catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.cancels)).toEqual([[{ reason_group: 'none', source: 'system' }, 1]]);
    expect(countsOf(recording.recorded, M.transitions)).toHaveLength(1);
  });
});
