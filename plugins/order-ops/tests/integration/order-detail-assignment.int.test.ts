import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ORDER_TIMELINE_WRITER } from '../../application/order-timeline-writer';
import type { OrderTimelineEntry, OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(952, 'test-order-detail-assignment', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);

/** Appends one timeline row to the order, as an order action does: in a transaction. */
async function appendRow(
  codOrderId: string,
  row: Pick<OrderTimelineEntry, 'kind' | 'actorKind' | 'actorId' | 'payload'>,
): Promise<void> {
  const store = suite.fixtures.a.stores[0];
  const ctx = await suite.app
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: store.channelToken });
  const writer = suite.app.get<OrderTimelineWriter>(ORDER_TIMELINE_WRITER);
  const businessId = toBusinessId(suite.fixtures.a.businessId);
  await suite.app
    .get(TransactionalConnection)
    .withTransaction(ctx, (tx) =>
      writer.append(new RequestTenantScope(tx, businessId), { codOrderId, storeId: store.id, ...row }),
    );
}

/** P4.S4 Task 6: the detail's assignment block, its `assign` action and the touch of a staff row (D4404, D4413, m12). */
describe('order detail assignment block and touch', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const detailOf = (codOrderId: string) => kit.http().rest('GET', `/orders/${codOrderId}/detail`);
  const ownerIdOf = async (): Promise<number> => {
    const [row] = await kit
      .http()
      .sql<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [a().owner.email]);
    if (row === undefined) throw new Error('no owner');
    return row.id;
  };
  const payload = (to: string, how: string, reason: string, from: string | null = null) => ({
    fromAssigneeId: from,
    toAssigneeId: to,
    how,
    reason,
    ruleId: null,
    hop: null,
  });

  it('answers how the order got its assignee, the history newest first, and names the people', async () => {
    // Arrange
    const order = await kit.place(store());
    const owner = await ownerIdOf();
    await kit
      .http()
      .sql(`UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = now(), "assignmentHops" = 1 WHERE id = $1`, [
        order.codOrderId,
        String(owner),
      ]);
    await appendRow(order.codOrderId, {
      kind: 'assignment',
      actorKind: 'system',
      actorId: null,
      payload: payload(String(owner), 'auto', 'evenly'),
    });
    await appendRow(order.codOrderId, {
      kind: 'assignment',
      actorKind: 'staff',
      actorId: owner,
      payload: payload(String(owner), 'manual', 'manual', String(owner)),
    });
    await kit.http().asOwner(a());

    // Act
    const detail = fieldsOf(await detailOf(order.codOrderId));

    // Assert
    expect(detail['assignment']).toMatchObject({
      how: 'manual',
      reason: 'manual',
      ruleId: null,
      hops: 1,
      flagged: false,
    });
    const history = (detail['assignment'] as { history: Record<string, unknown>[] }).history;
    expect(history.map((change) => [change['how'], change['reason'], change['actorKind']])).toEqual([
      ['manual', 'manual', 'staff'],
      ['auto', 'evenly', 'system'],
    ]);
    expect(detail['people']).toEqual([{ id: String(owner), name: expect.any(String) as string }]);
  });

  it('lists assign only for orders.edit with orders.view-all and team.members.view', async () => {
    // Arrange
    const order = await kit.place(store());

    // Act
    await kit.http().asOwner(a());
    const owner = fieldsOf(await detailOf(order.codOrderId));
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const noTeam = fieldsOf(await detailOf(order.codOrderId));
    const agent = await kit.http().asMember(a(), ['orders.view', 'orders.edit', 'team.members.view']);
    const assignedOnly = await detailOf(order.codOrderId);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [order.codOrderId, agent]);
    const ownOrder = await detailOf(order.codOrderId);

    // Assert
    expect(owner['allowedActions']).toContain('assign');
    expect(noTeam['allowedActions']).not.toContain('assign');
    // An assigned-only member never sees an order not assigned to them, and never hands their own away (R1).
    expect(assignedOnly.status).toBe(404);
    expect(ownOrder.status).toBe(200);
    expect(fieldsOf(ownOrder)['allowedActions']).not.toContain('assign');
  });

  it('touches the order on a staff comment, never on a system row or an assignment row', async () => {
    // Arrange
    const order = await kit.place(store());
    const owner = await ownerIdOf();
    const touchOf = async () =>
      (await kit.rowOf(order.codOrderId)) as { lastTouchedAt: Date | null; lastTouchedById: number | null };

    // Act
    await appendRow(order.codOrderId, { kind: 'edit', actorKind: 'system', actorId: null, payload: null });
    await appendRow(order.codOrderId, {
      kind: 'assignment',
      actorKind: 'staff',
      actorId: owner,
      payload: payload(String(owner), 'manual', 'manual'),
    });
    const untouched = await touchOf();
    await kit.http().asOwner(a());
    await kit.http().rest('POST', `/orders/${order.codOrderId}/comments`, { body: 'Called buyer' });
    const touched = await touchOf();

    // Assert
    expect(untouched).toMatchObject({ lastTouchedAt: null, lastTouchedById: null });
    expect(touched.lastTouchedAt).toBeInstanceOf(Date);
    expect(touched.lastTouchedById).toBe(owner);
  });
});
