import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderCommentsService } from '../../application/order-comments.service';
import { ORDER_OPS_ERROR_CODES as C, ORDER_COMMENT_MAX_PER_ORDER } from '../../domain/constants';
import { InMemoryNotes } from '../fakes/in-memory-notes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const ORDER = '1001';
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const NOW = new Date('2026-12-01T10:00:00Z');
const codeOf = (answer: PromiseSettledResult<unknown>): unknown =>
  answer.status === 'rejected' ? (answer.reason as { code: string }).code : 'resolved';

describe('OrderCommentsService', () => {
  let orders: InMemoryOrders;
  let notes: InMemoryNotes;
  let service: OrderCommentsService;

  beforeEach(() => {
    orders = new InMemoryOrders();
    notes = new InMemoryNotes();
    service = new OrderCommentsService({
      orders,
      comments: notes,
      events: notes,
      administrator: notes,
      activity: orders,
    });
    orders.add(A, aPendingOrder(ORDER));
  });

  it('adds a comment by the acting administrator, a comment row on the timeline naming only its id, and one activity row', async () => {
    // Act
    const comment = await service.add(caller, ORDER, { body: 'Buyer asked to call after 6pm' }, NOW);

    // Assert
    expect(comment).toEqual({ id: comment.id, body: 'Buyer asked to call after 6pm', authorId: '7', createdAt: NOW });
    expect(notes.events.map((kept) => kept.row)).toEqual([
      expect.objectContaining({
        kind: 'comment',
        from: null,
        to: null,
        actorId: 7,
        actorKind: 'staff',
        payload: { commentId: comment.id },
        occurredAt: NOW,
      }),
    ]);
    expect(orders.activities).toEqual([
      expect.objectContaining({
        action: 'orders.order.updated',
        summary: 'Order comment added',
        diff: { codOrderId: ORDER, from: null, to: null, changedFields: ['comments'] },
      }),
    ]);
  });

  it('lists the live comments and drops a deleted one, recording the delete', async () => {
    // Arrange
    const kept = await service.add(caller, ORDER, { body: 'First' }, NOW);
    const gone = await service.add(caller, ORDER, { body: 'Second' }, NOW);

    // Act
    await service.remove(caller, ORDER, gone.id, NOW);
    const listed = await service.list(caller, ORDER);

    // Assert
    expect(listed.map((comment) => comment.id)).toEqual([kept.id]);
    expect(orders.activities.map((row) => row.summary)).toEqual([
      'Order comment added',
      'Order comment added',
      'Order comment deleted',
    ]);
  });

  it("refuses a deleted, unknown or another order's comment as not found, changing nothing", async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002'));
    const other = await service.add(caller, '1002', { body: 'Other order' }, NOW);
    const deleted = await service.add(caller, ORDER, { body: 'Gone' }, NOW);
    await service.remove(caller, ORDER, deleted.id, NOW);
    const activities = orders.activities.length;

    // Act
    const answers = await Promise.allSettled(
      [other.id, deleted.id, '999999'].map((commentId) => service.remove(caller, ORDER, commentId, NOW)),
    );

    // Assert
    expect(answers.map(codeOf)).toEqual([C.COMMENT_NOT_FOUND, C.COMMENT_NOT_FOUND, C.COMMENT_NOT_FOUND]);
    expect(orders.activities).toHaveLength(activities);
    expect(await service.list(caller, '1002')).toHaveLength(1);
  });

  it('refuses a comment once the order holds the most it may, deleted ones counted, writing nothing', async () => {
    // Arrange
    for (let index = 0; index < ORDER_COMMENT_MAX_PER_ORDER - 1; index += 1) {
      await service.add(caller, ORDER, { body: `Note ${String(index)}` }, NOW);
    }
    const last = await service.add(caller, ORDER, { body: 'Last one' }, NOW);
    await service.remove(caller, ORDER, last.id, NOW);
    const [comments, events] = [notes.comments.length, notes.events.length];

    // Act
    const refused = await Promise.allSettled([service.add(caller, ORDER, { body: 'One too many' }, NOW)]);

    // Assert
    expect(refused.map(codeOf)).toEqual([C.COMMENT_LIMIT_REACHED]);
    expect([notes.comments.length, notes.events.length]).toEqual([comments, events]);
  });

  it('stores a reason the system requires at the limit too, and still refuses a comment after it', async () => {
    for (let index = 0; index < ORDER_COMMENT_MAX_PER_ORDER; index += 1) {
      await service.add(caller, ORDER, { body: `Note ${String(index)}` }, NOW);
    }

    await service.addRequiredReason(caller, ORDER, 'The courier gave more', NOW);
    const refused = await Promise.allSettled([service.add(caller, ORDER, { body: 'One too many' }, NOW)]);

    expect((await service.list(caller, ORDER)).at(-1)).toMatchObject({ body: 'The courier gave more', authorId: '7' });
    expect(notes.events).toHaveLength(ORDER_COMMENT_MAX_PER_ORDER + 1);
    expect(refused.map(codeOf)).toEqual([C.COMMENT_LIMIT_REACHED]);
  });

  it("answers not found on another business's or store's order for every call, writing nothing", async () => {
    // Arrange
    orders.add(B, aPendingOrder('2002'));
    orders.add(A, aPendingOrder('3003', { storeId: '2' }));

    // Act
    const answers = await Promise.allSettled(
      ['2002', '3003'].flatMap((id) => [
        service.list(caller, id),
        service.add(caller, id, { body: 'Hijack' }, NOW),
        service.addRequiredReason(caller, id, 'Hijack', NOW),
        service.remove(caller, id, '5001', NOW),
      ]),
    );

    // Assert
    expect(answers.map(codeOf)).toEqual(Array(8).fill(C.ORDER_NOT_FOUND));
    expect([notes.comments, notes.events, orders.activities]).toEqual([[], [], []]);
  });
});
