import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderActionsService } from '../../application/order-actions.service';
import { timelineWriterOf } from '../../application/order-timeline-writer';
import { BLOCK_CANCEL } from '../../domain/cancel-policy';
import {
  InMemoryCancelReasonStore,
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
} from '../fakes/in-memory-settings';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryNotes } from '../fakes/in-memory-notes';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

describe("a customer block's cancel (D4705)", () => {
  it('cancels without a reason where one is required, noted and recorded as the platform', async () => {
    // Arrange
    const orders = new InMemoryOrders();
    const reasons = new InMemoryCancelReasonStore();
    const settings = new InMemoryOrderSettingsStore();
    const notes = new InMemoryNotes();
    const ports = { orders, moves: orders, flags: orders, preConfirm: orders, devices: orders, activity: orders };
    const timeline = timelineWriterOf(notes);
    const statuses = new InMemoryCustomStatusStore();
    const service = new OrderActionsService({
      ...ports,
      reasons,
      statuses,
      settings,
      timeline,
      administrator: notes,
      merges: notes,
    });
    orders.add(A, aPendingOrder('1001'));
    await settings.save(A, { requireCancelReason: true });
    await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: false, sortOrder: 1 });

    // Act
    const cancelled = await service.cancel(caller, '1001', { note: 'customer blocked' }, BLOCK_CANCEL);

    // Assert
    expect(cancelled).toMatchObject({ status: 'canceled', cancelReasonId: null });
    const cancel = { reasonId: null, note: 'customer blocked', source: 'system', reasonGroup: 'none' };
    expect(orders.moves[0]?.details.cancel).toEqual(cancel);
  });
});
