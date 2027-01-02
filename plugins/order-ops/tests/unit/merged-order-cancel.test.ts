import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { cancelMerged } from '../../application/merge/cancel-merged';
import { OrderActionsService } from '../../application/order-actions.service';
import { timelineWriterOf } from '../../application/order-timeline-writer';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryNotes } from '../fakes/in-memory-notes';
import {
  InMemoryCancelReasonStore,
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
} from '../fakes/in-memory-settings';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

/** The system cancel of a merged-away order (D4803) and the restore guard on it (D4810). */
describe('merged order cancel', () => {
  let orders: InMemoryOrders;
  let notes: InMemoryNotes;
  let settings: InMemoryOrderSettingsStore;
  let reasons: InMemoryCancelReasonStore;
  let actions: OrderActionsService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    notes = new InMemoryNotes();
    settings = new InMemoryOrderSettingsStore();
    reasons = new InMemoryCancelReasonStore();
    const ports = { orders, moves: orders, flags: orders, preConfirm: orders, devices: orders, activity: orders };
    const notesPorts = { timeline: timelineWriterOf(notes, () => NOW), administrator: notes, merges: notes };
    const statuses = new InMemoryCustomStatusStore();
    actions = new OrderActionsService({ ...ports, reasons, statuses, settings, ...notesPorts });
  });

  it('cancels as the system with no reason and the kept number as note, past a required reason', async () => {
    // Arrange
    await settings.save(A, { requireCancelReason: true });
    await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: false, sortOrder: 1 });
    const order = aPendingOrder('1001');

    // Act
    await cancelMerged(orders, A, order, '#00000009');

    // Assert
    expect(orders.moves).toEqual([
      {
        id: '1001',
        to: 'Cancelled',
        details: { cancel: { reasonId: null, note: '#00000009', source: 'system', reasonGroup: 'merged' } },
      },
    ]);
    expect(orders.activities).toEqual([]);
  });

  it('refuses an order that is no longer pending, and moves nothing', async () => {
    // Act
    const answers = await Promise.allSettled([
      cancelMerged(orders, A, aPendingOrder('1002', { status: 'Cancelled' }), '#1'),
      cancelMerged(orders, A, aPendingOrder('1003', { status: 'Confirmed' }), '#1'),
    ]);

    // Assert
    expect(
      answers.map((answer) => (answer.status === 'rejected' ? (answer.reason as { code: string }).code : '')),
    ).toEqual([C.ORDER_MERGE_NOT_PENDING, C.ORDER_MERGE_NOT_PENDING]);
    expect(orders.moves).toEqual([]);
  });

  it('refuses to restore an order merged into another, and restores any other cancelled one', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1001'));
    orders.add(A, aPendingOrder('1002'));
    await cancelMerged(orders, A, aPendingOrder('1001'), '#1002');
    await actions.cancel(caller, '1002', {});
    const link = { codOrderId: '1001', storeId: '1', kind: 'edit', actorKind: 'staff' } as const;
    await timelineWriterOf(notes, () => NOW).append(A, { ...link, payload: { mergedInto: '1002' } });

    // Act
    const merged = actions.restore(caller, '1001');
    const other = await actions.restore(caller, '1002');

    // Assert
    await expect(merged).rejects.toMatchObject({ code: C.ORDER_MERGE_RESTORE_REFUSED });
    expect(other.status).toBe('pending');
    expect(orders.moves.map((move) => [move.id, move.to])).toEqual([
      ['1001', 'Cancelled'],
      ['1002', 'Cancelled'],
      ['1002', 'Pending'],
    ]);
  });

  it('refuses to restore a cancelled order of a found parcel, which its buyer never ordered', async () => {
    orders.add(A, aPendingOrder('1001', { status: 'Cancelled', foundParcelOfOrderId: '1002' }));

    await expect(actions.restore(caller, '1001')).rejects.toMatchObject({ code: C.FOUND_PARCEL_RESTORE_REFUSED });
    expect(orders.moves).toEqual([]);
  });

  it('refuses to restore a cancelled exchange, and restores an original whose exchange was cancelled (D5317)', async () => {
    // Arrange
    const money = { credit: 900, state: 'void', collect: 0, owed: 0 } as const;
    const exchange = { ofOrderId: '1002', siblingOrderId: null, money };
    orders.add(A, aPendingOrder('1001', { status: 'Cancelled', exchange }));
    orders.add(
      A,
      aPendingOrder('1002', {
        status: 'Cancelled',
        exchange: { ofOrderId: null, siblingOrderId: '1001', money: null },
      }),
    );

    // Act
    const refused = actions.restore(caller, '1001');
    const original = await actions.restore(caller, '1002');

    // Assert
    await expect(refused).rejects.toMatchObject({ code: C.EXCHANGE_RESTORE_REFUSED });
    expect(original.status).toBe('pending');
    expect(orders.moves.map((move) => move.id)).toEqual(['1002']);
  });
});
