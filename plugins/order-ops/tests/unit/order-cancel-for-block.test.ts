import { toBusinessId, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderActionsService } from '../../application/order-actions.service';
import { timelineWriterOf } from '../../application/order-timeline-writer';
import { BLOCK_CANCEL } from '../../domain/cancel-policy';
import { CancelReasonRequiredError, CancelReasonUnknownError } from '../../domain/errors';
import {
  InMemoryCancelReasonStore,
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
} from '../fakes/in-memory-settings';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryNotes } from '../fakes/in-memory-notes';

const A = { businessId: toBusinessId('1') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };

/** The action service over in-memory stores, with a pending order and one reason where a reason is required. */
async function requiringWorld() {
  const orders = new InMemoryOrders();
  const reasons = new InMemoryCancelReasonStore();
  const settings = new InMemoryOrderSettingsStore();
  const notes = new InMemoryNotes();
  const ports = { orders, moves: orders, flags: orders, preConfirm: orders, devices: orders, activity: orders };
  const service = new OrderActionsService({
    ...ports,
    reasons,
    statuses: new InMemoryCustomStatusStore(),
    settings,
    timeline: timelineWriterOf(notes),
    administrator: notes,
    merges: notes,
  });
  orders.add(A, aPendingOrder('1001'));
  await settings.save(A, { requireCancelReason: true });
  const reasonId = await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: false, sortOrder: 1 });
  return { service, orders, reasonId };
}

describe("a customer block's cancel (D4705, issue 619)", () => {
  it('is refused without a reason where one is required, in the check and in the cancel', async () => {
    // Arrange
    const { service, orders } = await requiringWorld();

    // Act
    const checked = service.checkBlockCancel(A, {});
    const cancelled = service.cancel(caller, '1001', {}, BLOCK_CANCEL);

    // Assert
    await expect(checked).rejects.toBeInstanceOf(CancelReasonRequiredError);
    await expect(cancelled).rejects.toBeInstanceOf(CancelReasonRequiredError);
    expect(orders.moves).toEqual([]);
  });

  it('records the chosen reason, noted "customer blocked" and recorded as the platform', async () => {
    // Arrange
    const { service, orders, reasonId } = await requiringWorld();

    // Act
    await service.cancel(caller, '1001', { cancelReasonId: toSnowflake(reasonId) }, BLOCK_CANCEL);

    // Assert
    const cancel = { reasonId, note: 'customer blocked', source: 'system', reasonGroup: 'custom' };
    expect(orders.moves[0]?.details.cancel).toMatchObject(cancel);
  });

  it("refuses another business's reason id", async () => {
    // Arrange
    const { service, reasonId } = await requiringWorld();

    // Act
    const checked = service.checkBlockCancel(
      { businessId: toBusinessId('2') },
      { cancelReasonId: toSnowflake(reasonId) },
    );

    // Assert
    await expect(checked).rejects.toBeInstanceOf(CancelReasonUnknownError);
  });
});
