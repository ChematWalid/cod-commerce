import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { describe, expect, it } from 'vitest';
import { tomorrow } from './endpoint-registry';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(969, 'test-order-actions-reach', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

describe("the order actions' reach and races (P4.S1 Task 9 review)", () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  it('refuses a role holding the action but not orders.view', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asMember(a(), ['orders.confirm', 'orders.cancel']);

    // Act
    const answers = [
      await kit.rest('POST', `/orders/confirm/${order.codOrderId}`),
      await kit.rest('POST', `/orders/cancel/${order.codOrderId}`, {}),
    ];

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([403, 403]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
  });

  it('lets an agent without orders.view-all act on their own assigned orders only', async () => {
    // Arrange
    const [unassigned, assigned] = [await kit.place(store()), await kit.place(store())];
    const agentId = await kit.http().asMember(a(), ['orders.view', 'orders.confirm']);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, assigned.codOrderId]);

    // Act
    const refused = await kit.rest('POST', `/orders/confirm/${unassigned.codOrderId}`);
    const allowed = await kit.rest('POST', `/orders/confirm/${assigned.codOrderId}`);

    // Assert
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([404, 'order-ops.order-not-found']);
    expect([allowed.status, fieldsOf(allowed)['status']]).toEqual([200, 'confirmed']);
    expect(await kit.rowOf(unassigned.codOrderId)).toMatchObject({ status: 'Pending' });
  });

  it('answers a concurrent double confirm with the same order, or a move conflict, and confirms once', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const answers = await Promise.all([
      kit.rest('POST', `/orders/confirm/${order.codOrderId}`),
      kit.rest('POST', `/orders/confirm/${order.codOrderId}`),
    ]);

    // Assert
    const ok = answers.filter((answer) => answer.status === 200);
    const refused = answers.filter((answer) => answer.status !== 200);
    expect(ok.length).toBeGreaterThan(0);
    for (const answer of ok) expect(answer.body).toEqual(ok[0]?.body);
    expect(refused.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual(
      refused.map(() => [409, 'order-ops.move-conflict']),
    );
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Confirmed/staff']);
  });

  it('unschedules a scheduled order with orders.schedule, and refuses it with orders.cancel alone', async () => {
    // Arrange
    const [first, second] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    for (const order of [first, second]) {
      await kit.rest('POST', `/orders/schedule/${order.codOrderId}`, { scheduleDate: tomorrow() });
    }

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.cancel']);
    const refused = await kit.rest('PATCH', `/orders/${second.codOrderId}`, { status: 'pending' });
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.schedule']);
    const unscheduled = await kit.rest('PATCH', `/orders/${first.codOrderId}`, { status: 'pending' });

    // Assert
    expect(refused.status).toBe(403);
    expect([unscheduled.status, fieldsOf(unscheduled)['status']]).toEqual([200, 'pending']);
    expect(await kit.eventsOf(first.codOrderId)).toEqual(['Pending>Scheduled/staff', 'Scheduled>Pending/staff']);
    expect(await kit.rowOf(second.codOrderId)).toMatchObject({ status: 'Scheduled' });
  });
});
