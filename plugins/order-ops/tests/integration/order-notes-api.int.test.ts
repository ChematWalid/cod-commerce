import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, type PermissionKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CodOrdersKit } from '../../../order-intake/tests/integration/cod-orders-kit';
import { TIMELINE_FIELDS } from './endpoint-registry';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, rowsOf } from './settings-api-kit';

const suite = orderActionsSuite(968, 'test-order-notes-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

describe('the order timeline and comments over REST and GraphQL (P4.S1 Task 10)', () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const store = () => a().stores[0];
  const comment = async (codOrderId: string, body = 'Call after 6pm') =>
    fieldsOf(await kit.http().rest('POST', `/orders/${codOrderId}/comments`, { body }));

  /** The four calls on one order, as `[status, …]`, with the comment `commentId` as the one to delete. */
  const answersOn = async (codOrderId: string, commentId: string): Promise<number[]> => {
    const base = `/orders/${codOrderId}`;
    const answers = [
      await kit.http().rest('GET', `${base}/timeline`),
      await kit.http().rest('GET', `${base}/comments`),
      await kit.http().rest('POST', `${base}/comments`, { body: 'Noted' }),
      await kit.http().rest('DELETE', `${base}/comments/${commentId}`),
    ];
    return answers.map((answer) => answer.status);
  };

  // Every order handler also needs `orders.view` on the order's store, and `orders.view-all` for an unassigned one (D4117).
  const VIEW: PermissionKey[] = ['orders.view', 'orders.view-all'];

  it.each<[string, PermissionKey[], number[]]>([
    ['nothing of orders', ['store.settings.edit'], [403, 403, 403, 403]],
    ['orders.view only', VIEW, [200, 200, 403, 403]],
    ['orders.comment without orders.view', ['orders.comment'], [403, 403, 403, 403]],
    ['orders.comment', [...VIEW, 'orders.comment'], [200, 200, 201, 403]],
    ['orders.comments.delete', [...VIEW, 'orders.comments.delete'], [200, 200, 403, 204]],
  ])('lets a member holding %s through exactly its handlers', async (_name, grants, expected) => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const target = await comment(order.codOrderId);
    await kit.http().asMember(a(), grants);

    // Act
    const statuses = await answersOn(order.codOrderId, String(target['id']));

    // Assert
    expect(statuses).toEqual(expected);
  });

  it('answers 404 on a store where the member lacks the permission, though it holds it on another', async () => {
    // Arrange
    const [first, second] = a().stores;
    const here = await kit.place(first);
    const there = await kit.place(second);
    await new CodOrdersKit(suite.app, suite.environment.adminClient).signInAsSplitMember(
      a(),
      ['orders.view', 'orders.view-all', 'orders.comment'],
      ['orders.view'],
    );

    // Act
    const refused = await kit.http().rest('POST', `/orders/${there.codOrderId}/comments`, { body: 'Hi' });
    const allowed = await kit.http().rest('POST', `/orders/${here.codOrderId}/comments`, { body: 'Hi' });

    // Assert
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([404, 'order-ops.order-not-found']);
    expect(allowed.status).toBe(201);
    expect(await kit.http().sql('SELECT id FROM order_comment WHERE "codOrderId" = $1', [there.codOrderId])).toEqual(
      [],
    );
  });

  it('keeps a comment through its life: timeline row by id only, listed, soft-deleted once, each audited', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    await kit.rest('POST', `/orders/confirm/${order.codOrderId}`);

    // Act
    const added = await comment(order.codOrderId, 'Buyer prefers evenings');
    const listed = rowsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/comments`));
    const timeline = fieldsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/timeline`));
    const deleted = await kit.http().rest('DELETE', `/orders/${order.codOrderId}/comments/${String(added['id'])}`);
    const again = await kit.http().rest('DELETE', `/orders/${order.codOrderId}/comments/${String(added['id'])}`);
    const after = rowsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/comments`));

    // Assert
    expect(listed).toEqual([
      { id: added['id'], body: 'Buyer prefers evenings', authorId: added['authorId'], createdAt: added['createdAt'] },
    ]);
    expect((timeline['statusHistory'] as { status: string }[]).map((stage) => stage.status)).toEqual([
      'pending',
      'confirmed',
    ]);
    expect(timeline['events']).toEqual([
      expect.objectContaining({
        kind: 'status',
        from: 'pending',
        to: 'confirmed',
        actorKind: 'staff',
        commentId: null,
      }),
      expect.objectContaining({
        kind: 'comment',
        from: null,
        to: null,
        actorId: added['authorId'],
        commentId: added['id'],
      }),
    ]);
    const payloads = await kit
      .http()
      .sql<{ payload: unknown }>(`SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'comment'`, [
        order.codOrderId,
      ]);
    expect(payloads).toEqual([{ payload: { commentId: added['id'] } }]);
    expect([deleted.status, again.status, fieldsOf(again)['code']]).toEqual([204, 404, 'order-ops.comment-not-found']);
    expect(after).toEqual([]);
    const audited = await kit
      .http()
      .sql<{ summary: string }>('SELECT summary FROM activity_log WHERE "entityId" = $1 AND action = $2 ORDER BY id', [
        order.codOrderId,
        ACTIVITY_ACTIONS.ORDER_UPDATED,
      ]);
    expect(audited.map((row) => row.summary)).toEqual(['Order comment added', 'Order comment deleted']);
  });

  it("answers comment not found for another order's or another business's comment, deleting neither", async () => {
    // Arrange
    const [mine, other, theirs] = [await kit.place(store()), await kit.place(store()), await kit.place(b().stores[0])];
    await kit.http().asOwner(b());
    const foreign = await comment(theirs.codOrderId);
    await kit.http().asOwner(a());
    const elsewhere = await comment(other.codOrderId);

    // Act
    const answers = await Promise.all(
      [elsewhere, foreign].map((target) =>
        kit.http().rest('DELETE', `/orders/${mine.codOrderId}/comments/${String(target['id'])}`),
      ),
    );

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [404, 'order-ops.comment-not-found'],
      [404, 'order-ops.comment-not-found'],
    ]);
    const live = await kit
      .http()
      .sql<{ id: string }>('SELECT id FROM order_comment WHERE id IN ($1, $2) AND "deletedAt" IS NULL ORDER BY id', [
        elsewhere['id'],
        foreign['id'],
      ]);
    expect(live.map((row) => row.id).sort()).toEqual([String(elsewhere['id']), String(foreign['id'])].sort());
  });

  it('refuses an empty or oversized comment', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const answers = await Promise.all(
      ['   ', 'x'.repeat(2001)].map((body) =>
        kit.http().rest('POST', `/orders/${order.codOrderId}/comments`, { body }),
      ),
    );

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
    ]);
  });

  it('runs the same handlers as GraphQL operations', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const id = order.codOrderId;

    // Act
    const added = await kit.gql(
      'mutation ($id: String!) { addCodOrderComment(id: $id, body: "Via GraphQL") { id body authorId } }',
      { id },
    );
    const commentId = (added.data?.['addCodOrderComment'] as { id: string }).id;
    const listed = await kit.gql('query ($id: String!) { codOrderComments(id: $id) { id body } }', { id });
    const timeline = await kit.gql(`query ($id: String!) { codOrderTimeline(id: $id) { ${TIMELINE_FIELDS} } }`, { id });
    const deleted = await kit.gql(
      'mutation ($id: String!, $c: String!) { deleteCodOrderComment(id: $id, commentId: $c) }',
      { id, c: commentId },
    );
    const unknown = await kit.gql('query { codOrderTimeline(id: "999999999") { events { kind } } }', {});

    // Assert
    expect(listed.data?.['codOrderComments']).toEqual([{ id: commentId, body: 'Via GraphQL' }]);
    expect(timeline.data?.['codOrderTimeline']).toMatchObject({
      statusHistory: [{ status: 'pending' }],
      events: [{ kind: 'comment', commentId }],
    });
    expect(deleted.data?.['deleteCodOrderComment']).toBe(true);
    expect(unknown.code).toBe('order-ops.order-not-found');
  });
});
