import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ORDER_BULK_MAX } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(992, 'test-order-bulk-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const BULK = `mutation ($input: BulkSetCodOrderStatusInput!) { bulkSetCodOrderStatus(input: $input) { id ok code } }`;
const NOT_FOUND = 'order-ops.order-not-found';

const bulk = (body: unknown): Promise<RestAnswer> => kit.rest('POST', '/orders/bulk', body);
const statusOf = async (codOrderId: string): Promise<unknown> => (await kit.rowOf(codOrderId))['status'];

describe('the bulk status change API (P4.S2 Task 7, D4210)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  it('moves each order on its own, answers each id once in request order, and keeps the counter in step', async () => {
    // Arrange
    const [first, second, cancelled] = [await kit.place(store()), await kit.place(store()), await kit.place(store())];
    const theirs = await kit.place(suite.fixtures.b.stores[0]);
    await kit.http().asOwner(a());
    await bulk({ ids: [cancelled.codOrderId], status: 'canceled' });

    // Act
    const ids = [first.codOrderId, cancelled.codOrderId, first.codOrderId, theirs.codOrderId, second.codOrderId];
    const answer = await bulk({ ids, status: 'confirmed' });

    // Assert
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual([
      { id: first.codOrderId, ok: true },
      { id: cancelled.codOrderId, ok: false, code: 'order-ops.illegal-transition' },
      { id: theirs.codOrderId, ok: false, code: NOT_FOUND },
      { id: second.codOrderId, ok: true },
    ]);
    expect(await Promise.all([first, second, cancelled, theirs].map((o) => statusOf(o.codOrderId)))).toEqual([
      'Confirmed',
      'Confirmed',
      'Cancelled',
      'Pending',
    ]);
    const counts = await kit.countsOf(store());
    expect(counts.counted).toEqual(counts.actual);
  });

  it('cancels with the reason the policy requires, and refuses each order cancelled without one', async () => {
    // Arrange
    const [first, second] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    await kit.http().rest('PUT', '/order-settings', { requireCancelReason: true, useLabelStatuses: false });
    const reasonId = String(
      fieldsOf(await kit.http().rest('POST', '/cancel-reasons', { name: 'Bulk', color: 'red' }))['id'],
    );

    // Act
    const without = await bulk({ ids: [first.codOrderId], status: 'canceled' });
    const withReason = await bulk({
      ids: [first.codOrderId, second.codOrderId],
      status: 'canceled',
      cancelReasonId: reasonId,
    });

    // Assert
    expect(without.body).toEqual([{ id: first.codOrderId, ok: false, code: 'order-ops.cancel-reason-required' }]);
    expect(withReason.body).toEqual([
      { id: first.codOrderId, ok: true },
      { id: second.codOrderId, ok: true },
    ]);
    expect((await kit.rowOf(second.codOrderId))['cancelReasonId']).toBe(reasonId);
    await kit.http().rest('PUT', '/order-settings', { requireCancelReason: false, useLabelStatuses: false });
  });

  it("refuses an assigned-only agent's unassigned order as not found, and moves the assigned one", async () => {
    // Arrange
    const [unassigned, assigned] = [await kit.place(store()), await kit.place(store())];
    const agentId = await kit.http().asMember(a(), ['orders.view', 'orders.confirm']);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, assigned.codOrderId]);

    // Act
    const answer = await bulk({ ids: [unassigned.codOrderId, assigned.codOrderId], status: 'confirmed' });

    // Assert
    expect(answer.body).toEqual([
      { id: unassigned.codOrderId, ok: false, code: NOT_FOUND },
      { id: assigned.codOrderId, ok: true },
    ]);
    expect(await statusOf(unassigned.codOrderId)).toBe('Pending');
  });

  it('answers the same over GraphQL, and leaves a forged foreign id unchanged', async () => {
    // Arrange
    const theirs = await kit.place(suite.fixtures.b.stores[0]);
    await kit.http().asOwner(a());

    // Act
    const outcome = await kit.gql(BULK, { input: { ids: [theirs.codOrderId], status: 'confirmed', note: null } });

    // Assert
    expect(outcome.data?.['bulkSetCodOrderStatus']).toEqual([{ id: theirs.codOrderId, ok: false, code: NOT_FOUND }]);
    expect(await statusOf(theirs.codOrderId)).toBe('Pending');
  });

  it(`refuses more than ${String(ORDER_BULK_MAX)} ids, and a caller without orders.view`, async () => {
    // Arrange
    const order = await kit.place(store());
    const tooMany = Array.from({ length: ORDER_BULK_MAX + 1 }, (_, index) => String(index + 1));
    await kit.http().asOwner(a());
    const over = await bulk({ ids: tooMany, status: 'confirmed' });
    await kit.http().asMember(a(), ['orders.confirm']);

    // Act
    const forbidden = await bulk({ ids: [order.codOrderId], status: 'confirmed' });
    const graphql = await kit.gql(BULK, { input: { ids: [order.codOrderId], status: 'confirmed' } });

    // Assert
    expect([over.status, fieldsOf(over)['code']]).toEqual([400, 'order-ops.invalid-input']);
    expect(forbidden.status).toBe(403);
    expect(graphql.code).toBe('FORBIDDEN');
    expect(await statusOf(order.codOrderId)).toBe('Pending');
  });
});
