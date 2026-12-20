import { toBusinessId, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderActionsService } from '../../application/order-actions.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  InMemoryCancelReasonStore,
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
} from '../fakes/in-memory-settings';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryNotes } from '../fakes/in-memory-notes';
import { timelineWriterOf } from '../../application/order-timeline-writer';

const NOW = new Date('2026-12-04T10:00:00.000Z');
const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const ORDER = '1001';
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const coded = (code: string): unknown => expect.objectContaining({ code }) as unknown;
const refusalOf = (answer: PromiseSettledResult<unknown>): unknown =>
  answer.status === 'rejected' ? (answer.reason as unknown) : undefined;

describe('OrderActionsService', () => {
  let orders: InMemoryOrders;
  let reasons: InMemoryCancelReasonStore;
  let statuses: InMemoryCustomStatusStore;
  let settings: InMemoryOrderSettingsStore;
  let service: OrderActionsService;
  let notes: InMemoryNotes;

  beforeEach(() => {
    orders = new InMemoryOrders();
    reasons = new InMemoryCancelReasonStore();
    statuses = new InMemoryCustomStatusStore();
    settings = new InMemoryOrderSettingsStore();
    notes = new InMemoryNotes();
    const ports = { orders, moves: orders, flags: orders, preConfirm: orders, devices: orders, activity: orders };
    const notesPorts = { timeline: timelineWriterOf(notes, () => NOW), administrator: notes, merges: notes };
    service = new OrderActionsService({ ...ports, reasons, statuses, settings, ...notesPorts });
    orders.add(A, aPendingOrder(ORDER));
  });

  it("answers not found for an unknown id, another store's and another business's order alike", async () => {
    // Arrange
    orders.add(B, aPendingOrder('2002'));
    orders.add(A, aPendingOrder('3003', { storeId: '2' }));

    // Act
    const answers = await Promise.allSettled(['9999', '2002', '3003'].map((id) => service.confirm(caller, id)));

    // Assert
    expect(answers.map(refusalOf)).toEqual([
      coded(C.ORDER_NOT_FOUND),
      coded(C.ORDER_NOT_FOUND),
      coded(C.ORDER_NOT_FOUND),
    ]);
    expect(orders.moves).toEqual([]);
  });

  it('confirms once: a second confirm answers the same order and runs nothing again', async () => {
    // Arrange
    const warning = { checkId: 'stock', message: 'low', lines: ['7'] };
    orders.preConfirmOutcome = { warnings: [warning] };

    // Act
    const first = await service.confirm(caller, ORDER);
    const second = await service.confirm(caller, ORDER);

    // Assert
    expect(first).toMatchObject({ id: ORDER, status: 'confirmed', warnings: [warning] });
    expect(second).toMatchObject({ id: ORDER, status: 'confirmed', warnings: [] });
    expect([orders.moves.length, orders.preConfirmRuns, orders.activities.length]).toEqual([1, 1, 1]);
    expect(orders.activities[0]).toMatchObject({
      action: 'orders.order.status-changed',
      storeId: '1',
      diff: { codOrderId: ORDER, from: 'Pending', to: 'Confirmed', changedFields: ['status'] },
    });
  });

  it('refuses a blocked confirm with the check reason and moves nothing', async () => {
    // Arrange
    orders.preConfirmOutcome = { warnings: [], blocked: { checkId: 'stock', reason: 'out-of-stock' } };

    // Act
    const confirm = service.confirm(caller, ORDER);

    // Assert
    await expect(confirm).rejects.toMatchObject({ code: C.CONFIRM_BLOCKED, reason: 'out-of-stock' });
    expect([orders.moves, orders.activities]).toEqual([[], []]);
  });

  it('cancels at once with no reason when the business has none, even with a reason required', async () => {
    // Arrange
    await settings.save(A, { requireCancelReason: true });

    // Act
    const cancelled = await service.cancel(caller, ORDER, {});

    // Assert
    expect(cancelled).toMatchObject({ status: 'canceled', cancelReasonId: null });
    expect(orders.moves[0]?.details.cancel).toMatchObject({ reasonId: null, reasonGroup: 'none' });
  });

  it('applies the cancel policy before moving: required, note, archived and foreign reasons', async () => {
    // Arrange
    await settings.save(A, { requireCancelReason: true });
    const noted = await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: true, sortOrder: 1 });
    const old = await reasons.insert(A, { name: 'Old', color: 'red', askForNote: false, sortOrder: 2 });
    await reasons.update(A, old, { archived: true });
    const foreign = await reasons.insert(B, { name: 'Theirs', color: 'red', askForNote: false, sortOrder: 1 });

    // Act
    const answers = await Promise.allSettled([
      service.cancel(caller, ORDER, {}),
      service.cancel(caller, ORDER, { cancelReasonId: toSnowflake(noted) }),
      service.cancel(caller, ORDER, { cancelReasonId: toSnowflake(old) }),
      service.cancel(caller, ORDER, { cancelReasonId: toSnowflake(foreign) }),
    ]);

    // Assert
    expect(answers.map(refusalOf)).toEqual([
      coded(C.CANCEL_REASON_REQUIRED),
      coded(C.CANCEL_NOTE_REQUIRED),
      coded(C.CANCEL_REASON_ARCHIVED),
      coded(C.CANCEL_REASON_UNKNOWN),
    ]);
    expect(orders.moves).toEqual([]);
  });

  it('records the chosen reason and note, naming both fields in the activity row', async () => {
    // Arrange
    const noted = await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: true, sortOrder: 1 });

    // Act
    const cancelled = await service.cancel(caller, ORDER, { cancelReasonId: toSnowflake(noted), note: 'moved away' });

    // Assert
    expect(cancelled).toMatchObject({ status: 'canceled', cancelReasonId: noted });
    expect(orders.moves[0]?.details.cancel).toMatchObject({ reasonId: noted, reasonGroup: 'custom' });
    expect(orders.activities[0]?.diff.changedFields).toEqual(['status', 'cancelReasonId', 'cancelNote']);
  });

  it('restores a cancelled order only; a pending one is left as it is', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { status: 'Confirmed' }));
    await service.cancel(caller, ORDER, {});

    // Act
    const restored = await service.restore(caller, ORDER);
    const again = await service.restore(caller, ORDER);
    const confirmed = service.restore(caller, '1002');

    // Assert
    expect([restored.status, again.status]).toEqual(['pending', 'pending']);
    await expect(confirmed).rejects.toMatchObject({ code: C.ILLEGAL_TRANSITION });
    expect(orders.moves.map((move) => move.to)).toEqual(['Cancelled', 'Pending']);
  });

  it('schedules a pending order, and moves the callback of a scheduled one without a move', async () => {
    // Arrange
    const first = '2027-01-02T10:00:00.000Z';
    const later = '2027-01-03T10:00:00.000Z';

    // Act
    await service.schedule(caller, ORDER, { scheduleDate: first });
    const moved = await service.schedule(caller, ORDER, { scheduleDate: later });

    // Assert
    expect(moved).toMatchObject({ status: 'scheduled', scheduledAt: new Date(later) });
    expect(orders.moves.map((move) => move.to)).toEqual(['Scheduled']);
    expect(orders.activities.map((row) => [row.action, row.diff.changedFields])).toEqual([
      ['orders.order.status-changed', ['status', 'scheduledAt']],
      ['orders.order.updated', ['scheduledAt']],
    ]);
    // The move's timeline row is the process hook's; the reschedule writes its own edit row.
    expect(notes.events.map((kept) => kept.row)).toEqual([
      {
        id: expect.any(String) as string,
        storeId: '1',
        codOrderId: ORDER,
        kind: 'edit',
        from: null,
        to: null,
        actorKind: 'staff',
        actorId: 7,
        payload: { changedFields: ['scheduledAt'], scheduledAt: later },
        occurredAt: NOW,
      },
    ]);
  });

  it('writes an edit timeline row naming fields only for a spam flag or a trusted device', async () => {
    // Act
    await service.markSpam(caller, ORDER);
    await service.trustDevice(caller, ORDER);

    // Assert
    expect(notes.events.map((kept) => [kept.row.kind, kept.row.payload])).toEqual([
      ['edit', { changedFields: ['isSpam'] }],
      ['edit', { changedFields: ['deviceId'] }],
    ]);
  });

  it('sets an active custom order status by name and shows its colour; a label or unknown name is refused', async () => {
    // Arrange
    const base = { description: '', isActive: true } as const;
    const id = await statuses.insert(A, { ...base, kind: 'order', name: 'Called twice', color: 'amber' });
    await statuses.insert(A, { ...base, kind: 'label', name: 'Fragile', color: 'red' });

    // Act
    const set = await service.setCustomStatus(caller, ORDER, 'Called twice');
    const label = service.setCustomStatus(caller, ORDER, 'Fragile');
    const unknown = service.setCustomStatus(caller, ORDER, 'Nope');

    // Assert
    expect(set.customStatus).toEqual({ id, name: 'Called twice', color: 'amber' });
    await expect(label).rejects.toMatchObject({ code: C.ORDER_STATUS_UNKNOWN });
    await expect(unknown).rejects.toMatchObject({ code: C.ORDER_STATUS_UNKNOWN });
    expect(orders.activities.map((row) => row.diff.changedFields)).toEqual([['customStatusId']]);
    expect(notes.events.map((kept) => kept.row.payload)).toEqual([
      { changedFields: ['customStatusId'], customStatusId: id },
    ]);
  });

  it('marks a pending order as spam once and refuses any other state', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { status: 'Confirmed' }));

    // Act
    const marked = await service.markSpam(caller, ORDER);
    await service.markSpam(caller, ORDER);
    const confirmed = service.markSpam(caller, '1002');

    // Assert
    expect(marked.isSpam).toBe(true);
    await expect(confirmed).rejects.toMatchObject({ code: C.ORDER_NOT_PENDING });
    expect(orders.activities.map((row) => row.diff.changedFields)).toEqual([['isSpam']]);
  });

  it("trusts the order's device once, however often asked, and refuses an order placed without one", async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { deviceId: null }));

    // Act
    await service.trustDevice(caller, ORDER);
    await service.trustDevice(caller, ORDER);
    const missing = service.trustDevice(caller, '1002');

    // Assert
    await expect(missing).rejects.toMatchObject({ code: C.DEVICE_MISSING });
    expect(orders.trusted).toEqual([`${ORDER}:00000000-0000-4000-8000-000000000001`]);
    expect(orders.activities.map((row) => row.diff.changedFields)).toEqual([['deviceId']]);
  });

  it('reaches only its own orders on a store where the caller sees assigned rows only', async () => {
    // Arrange
    const agent: ActionCaller = { ...caller, assigned: { storeIds: ['1'], administratorId: '5' } };
    orders.add(A, aPendingOrder('1002', { assigneeId: '5' }));
    orders.add(A, aPendingOrder('1003', { assigneeId: '6' }));

    // Act
    const answers = await Promise.allSettled([ORDER, '1002', '1003'].map((id) => service.confirm(agent, id)));

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual(['rejected', 'fulfilled', 'rejected']);
    expect(answers.map(refusalOf)).toEqual([coded(C.ORDER_NOT_FOUND), undefined, coded(C.ORDER_NOT_FOUND)]);
  });

  it('answers the order when a sibling request made the same move first, and a conflict for another', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002'));
    orders.siblingMoves.set(ORDER, 'Confirmed');
    orders.siblingMoves.set('1002', 'Cancelled');

    // Act
    const same = await service.confirm(caller, ORDER);
    const other = service.confirm(caller, '1002');

    // Assert
    expect(same).toMatchObject({ id: ORDER, status: 'confirmed' });
    await expect(other).rejects.toMatchObject({ code: C.MOVE_CONFLICT });
    expect(orders.activities).toEqual([]);
  });

  it('unschedules a scheduled order back to pending, and refuses a cancelled one', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { status: 'Cancelled' }));
    await service.schedule(caller, ORDER, { scheduleDate: '2027-01-02T10:00:00.000Z' });

    // Act
    const unscheduled = await service.unschedule(caller, ORDER);
    const cancelled = service.unschedule(caller, '1002');

    // Assert
    expect(unscheduled.status).toBe('pending');
    await expect(cancelled).rejects.toMatchObject({ code: C.ILLEGAL_TRANSITION });
    expect(orders.moves.map((move) => move.to)).toEqual(['Scheduled', 'Pending']);
  });
});
