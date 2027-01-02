import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderTimelineService } from '../../application/order-timeline.service';
import { ORDER_OPS_ERROR_CODES as C, ORDER_TIMELINE_MAX_EVENTS } from '../../domain/constants';
import type { NewOrderEvent } from '../../domain/ports/order-event-store.port';
import { InMemoryNotes } from '../fakes/in-memory-notes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const ORDER = '1001';
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const at = (iso: string): Date => new Date(iso);
const MINUTE_MS = 60_000;

const anEvent = (over: Partial<NewOrderEvent>): NewOrderEvent => ({
  storeId: '1',
  codOrderId: ORDER,
  kind: 'status',
  from: null,
  to: null,
  actorId: 7,
  actorKind: 'staff',
  payload: null,
  occurredAt: at('2026-12-01T10:00:00Z'),
  ...over,
});

describe('OrderTimelineService', () => {
  let orders: InMemoryOrders;
  let notes: InMemoryNotes;
  let service: OrderTimelineService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    notes = new InMemoryNotes();
    service = new OrderTimelineService({ orders, events: notes });
    orders.add(A, aPendingOrder(ORDER, { createdAt: at('2026-12-01T10:00:00Z') }));
  });

  it('answers only the latest rows, oldest first, once the order has more than the timeline shows', async () => {
    // Arrange
    const extra = 3;
    for (let minute = 0; minute < ORDER_TIMELINE_MAX_EVENTS + extra; minute += 1) {
      const occurredAt = new Date(at('2026-12-01T10:00:00Z').getTime() + minute * MINUTE_MS);
      await notes.append(A, anEvent({ kind: 'comment', payload: { commentId: String(minute) }, occurredAt }));
    }

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-02T10:00:00Z'));

    // Assert
    expect(events).toHaveLength(ORDER_TIMELINE_MAX_EVENTS);
    expect(events[0]?.commentId).toBe(String(extra));
    expect(events.at(-1)?.commentId).toBe(String(ORDER_TIMELINE_MAX_EVENTS + extra - 1));
  });

  it('builds the status history from creation and the status rows, each stage lasting until the next', async () => {
    // Arrange: rows read out of order, a comment between them
    await notes.append(A, anEvent({ from: 'Confirmed', to: 'Cancelled', occurredAt: at('2026-12-01T11:00:00Z') }));
    await notes.append(A, anEvent({ from: 'Pending', to: 'Confirmed', occurredAt: at('2026-12-01T10:10:00Z') }));
    await notes.append(
      A,
      anEvent({ kind: 'comment', payload: { commentId: '42' }, occurredAt: at('2026-12-01T10:20:00Z') }),
    );

    // Act
    const { statusHistory } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    expect(statusHistory).toEqual([
      { date: at('2026-12-01T10:00:00Z'), status: 'pending', duration: 10 * MINUTE_MS },
      { date: at('2026-12-01T10:10:00Z'), status: 'confirmed', duration: 50 * MINUTE_MS },
      { date: at('2026-12-01T11:00:00Z'), status: 'canceled', duration: 60 * MINUTE_MS },
    ]);
  });

  it('lists every row oldest first in API statuses, with ids, times and field names but never a note', async () => {
    // Arrange
    const cancel = anEvent({ from: 'Pending', to: 'Cancelled', occurredAt: at('2026-12-01T11:00:00Z') });
    await notes.append(A, { ...cancel, payload: { cancelReasonId: '55', cancelNote: 'buyer details' } });
    await notes.append(
      A,
      anEvent({ kind: 'comment', payload: { commentId: '42' }, occurredAt: at('2026-12-01T10:20:00Z') }),
    );
    await notes.append(A, anEvent({ from: 'Pending', to: 'Confirmed', actorId: null, actorKind: 'system' }));
    const edit = { changedFields: ['scheduledAt'], scheduledAt: '2026-12-03T09:00:00.000Z' };
    await notes.append(A, anEvent({ kind: 'edit', payload: edit, occurredAt: at('2026-12-01T10:30:00Z') }));

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    const none = {
      ...{ commentId: null, cancelReasonId: null, scheduledAt: null, changedFields: [] },
      ...{ diff: null, mergedWith: null, exchangeWith: null, exchangeCode: null, returnState: null, note: null },
      atLastCount: [],
    };
    expect(events).toEqual([
      {
        ...none,
        at: at('2026-12-01T10:00:00Z'),
        kind: 'status',
        from: 'pending',
        to: 'confirmed',
        actorKind: 'system',
        actorId: null,
      },
      {
        ...none,
        at: at('2026-12-01T10:20:00Z'),
        kind: 'comment',
        from: null,
        to: null,
        actorKind: 'staff',
        actorId: '7',
        commentId: '42',
      },
      {
        ...none,
        at: at('2026-12-01T10:30:00Z'),
        kind: 'edit',
        from: null,
        to: null,
        actorKind: 'staff',
        actorId: '7',
        scheduledAt: at('2026-12-03T09:00:00Z'),
        changedFields: ['scheduledAt'],
      },
      {
        ...none,
        at: at('2026-12-01T11:00:00Z'),
        kind: 'status',
        from: 'pending',
        to: 'canceled',
        actorKind: 'staff',
        actorId: '7',
        cancelReasonId: '55',
      },
    ]);
    expect(JSON.stringify(events)).not.toContain('buyer details');
  });

  it('shows the note of a parcel dealt with by hand, and what was said of each product counted since', async () => {
    const atLastCount = [{ name: 'Shirt', wasBack: true }];
    const payload = { changedFields: ['parcelHandledGoodsBack'], byHandNote: 'In the yard', atLastCount };
    await notes.append(A, anEvent({ kind: 'edit', payload }));

    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    expect(events[0]).toMatchObject({ note: 'In the yard', atLastCount });
  });

  it("answers an order edit's numbers with its changed field names (D4309)", async () => {
    // Arrange
    const payload = {
      changedFields: ['items', 'total'],
      totalBefore: 3_100,
      totalAfter: 5_100,
      shippingBefore: 600,
      shippingAfter: 600,
      shippingSource: 'quote',
      manualDiscount: 0,
      qtyChanges: ['7:1:2'],
      contentsChanged: ['90'],
    };
    await notes.append(A, anEvent({ kind: 'edit', payload }));

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    expect(events[0]).toMatchObject({
      changedFields: ['items', 'total'],
      diff: {
        totalBefore: 3_100,
        totalAfter: 5_100,
        shippingBefore: 600,
        shippingAfter: 600,
        shippingSource: 'quote',
        manualDiscount: 0,
        qtyChanges: ['7:1:2'],
        contentsChanged: ['90'],
      },
    });
  });

  it('names the other order of a merge on both link rows, as no edit numbers (P4.S5b, D4805)', async () => {
    // Arrange
    await notes.append(A, anEvent({ kind: 'edit', payload: { mergedFrom: '1002' } }));
    await notes.append(A, anEvent({ kind: 'edit', payload: { mergedInto: '1003' } }));

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    expect(events.map((event) => [event.mergedWith, event.diff, event.changedFields])).toEqual([
      ['1002', null, []],
      ['1003', null, []],
    ]);
  });

  it("names the other order on an exchange's rows, and what they warn of; a return's row names none", async () => {
    // Arrange
    const link = { linkedOrderId: '1002' };
    await notes.append(A, anEvent({ kind: 'exchange', payload: link }));
    await notes.append(A, anEvent({ kind: 'exchange', payload: { ...link, code: 'return-not-reopened' } }));
    await notes.append(A, anEvent({ kind: 'return', payload: { ...link, code: 'other' } }));

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    expect(events.map((event) => [event.exchangeWith, event.exchangeCode])).toEqual([
      ['1002', null],
      ['1002', 'return-not-reopened'],
      [null, null],
    ]);
  });

  it("says what happened to a return on its row, and nothing on another row's", async () => {
    // Arrange
    const payload = { returnId: '9', returnState: 'processed' };
    await notes.append(A, anEvent({ kind: 'return', payload }));
    await notes.append(A, anEvent({ kind: 'exchange', payload }));

    // Act
    const { events } = await service.timeline(caller, ORDER, at('2026-12-01T12:00:00Z'));

    // Assert
    expect(events.map((event) => event.returnState)).toEqual(['processed', null]);
  });

  it('keeps the status history whole when comments fill the timeline cap', async () => {
    // Arrange
    await notes.append(A, anEvent({ from: 'Pending', to: 'Confirmed', occurredAt: at('2026-12-01T10:05:00Z') }));
    for (let minute = 0; minute < ORDER_TIMELINE_MAX_EVENTS; minute += 1) {
      const occurredAt = new Date(at('2026-12-01T10:10:00Z').getTime() + minute * MINUTE_MS);
      await notes.append(A, anEvent({ kind: 'comment', payload: { commentId: String(minute) }, occurredAt }));
    }

    // Act
    const { statusHistory } = await service.timeline(caller, ORDER, at('2026-12-03T10:00:00Z'));

    // Assert
    expect(statusHistory.map((stage) => stage.status)).toEqual(['pending', 'confirmed']);
    expect(statusHistory[1]?.date).toEqual(at('2026-12-01T10:05:00Z'));
  });

  it("answers not found for an unknown id, another store's and another business's order alike", async () => {
    // Arrange
    orders.add(B, aPendingOrder('2002'));
    orders.add(A, aPendingOrder('3003', { storeId: '2' }));

    // Act
    const answers = await Promise.allSettled(['9999', '2002', '3003'].map((id) => service.timeline(caller, id)));

    // Assert
    expect(answers.map((answer) => answer.status === 'rejected' && (answer.reason as { code: string }).code)).toEqual([
      C.ORDER_NOT_FOUND,
      C.ORDER_NOT_FOUND,
      C.ORDER_NOT_FOUND,
    ]);
  });
});
