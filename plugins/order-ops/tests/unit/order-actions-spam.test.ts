import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderActionsService } from '../../application/order-actions.service';
import { timelineWriterOf } from '../../application/order-timeline-writer';
import { InMemoryNotes } from '../fakes/in-memory-notes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import {
  InMemoryCancelReasonStore,
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
} from '../fakes/in-memory-settings';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

describe('the spam mark of an order', () => {
  let orders: InMemoryOrders;
  let notes: InMemoryNotes;
  let service: OrderActionsService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    notes = new InMemoryNotes();
    service = new OrderActionsService({
      orders,
      moves: orders,
      flags: orders,
      preConfirm: orders,
      devices: orders,
      activity: orders,
      reasons: new InMemoryCancelReasonStore(),
      statuses: new InMemoryCustomStatusStore(),
      settings: new InMemoryOrderSettingsStore(),
      timeline: timelineWriterOf(notes),
      administrator: notes,
    });
  });

  it('takes the spam mark off once, with its activity and timeline rows', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { isSpam: true }));

    // Act
    const cleared = await service.unmarkSpam(caller, '1002');
    await service.unmarkSpam(caller, '1002');

    // Assert
    expect(cleared.isSpam).toBe(false);
    expect(orders.activities.map((row) => [row.summary, row.diff.changedFields])).toEqual([
      ['Spam mark taken off', ['isSpam']],
    ]);
    expect(notes.events.map((kept) => kept.row.payload)).toEqual([{ changedFields: ['isSpam'] }]);
  });

  it('says in the activity that a confirm took the spam mark off', async () => {
    orders.add(A, aPendingOrder('1002', { isSpam: true }));

    await service.confirm(caller, '1002');

    expect(orders.activities.map((row) => row.diff.changedFields)).toEqual([['status', 'isSpam']]);
  });
});
