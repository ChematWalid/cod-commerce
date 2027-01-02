import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, REQUEST_ERROR_CODES } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { CodOrdersKit } from '../../../order-intake/tests/integration/cod-orders-kit';
import type { PreConfirmResult } from '../../domain/pre-confirm';
import { type PreConfirmCheckRegistrar, PRE_CONFIRM_CHECKS } from '../../infrastructure/pre-confirm-checks';
import { RESULT_FIELDS, tomorrow } from './endpoint-registry';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(963, 'test-order-actions-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);
/** What the test check answers per order: a verdict, or `throw` for a check that fails. */
const verdicts = new Map<string, PreConfirmResult | 'throw'>();

const statusesOf = (answers: readonly { status: number }[]): number[] => answers.map((answer) => answer.status);

describe('the order actions over REST and GraphQL (P4.S1 Task 9)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  beforeAll(() => {
    suite.app.get<PreConfirmCheckRegistrar>(PRE_CONFIRM_CHECKS).register({
      id: 'test-check',
      check: (_ctx, _scope, order) => {
        const verdict = verdicts.get(order.id) ?? { kind: 'ok' };
        if (verdict === 'throw') return Promise.reject(new Error('check backend down'));
        return Promise.resolve(verdict);
      },
    });
  });

  it('refuses each action without its permission, and lets the permission through', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asMember(a(), ['orders.view']);

    // Act
    const refused = await Promise.all([
      kit.rest('POST', `/orders/confirm/${order.codOrderId}`),
      kit.rest('POST', `/orders/cancel/${order.codOrderId}`, {}),
      kit.rest('POST', `/orders/schedule/${order.codOrderId}`, { scheduleDate: tomorrow() }),
      kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'confirmed' }),
      kit.rest('POST', `/orders/${order.codOrderId}/trust-device`),
      kit.rest('POST', `/orders/${order.codOrderId}/mark-spam`),
    ]);
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.confirm']);
    const confirmed = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'confirmed' });

    // Assert
    expect(statusesOf(refused)).toEqual([403, 403, 403, 403, 403, 403]);
    expect(confirmed.status).toBe(200);
    expect(fieldsOf(confirmed)).toMatchObject({ id: order.codOrderId, status: 'confirmed', warnings: [] });
  });

  it("answers 404 on a store where the member lacks the action's permission, though it holds it on another", async () => {
    // Arrange
    const [first, second] = a().stores;
    const here = await kit.place(first);
    const there = await kit.place(second);
    await new CodOrdersKit(suite.app, suite.environment.adminClient).signInAsSplitMember(
      a(),
      ['orders.view', 'orders.view-all', 'orders.confirm'],
      ['orders.view'],
    );

    // Act
    const refused = await kit.rest('POST', `/orders/confirm/${there.codOrderId}`);
    const allowed = await kit.rest('POST', `/orders/confirm/${here.codOrderId}`);

    // Assert
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([404, 'order-ops.order-not-found']);
    expect(allowed.status).toBe(200);
    expect(await kit.rowOf(there.codOrderId)).toMatchObject({ status: 'Pending' });
  });

  it('confirms once: a double confirm answers the same order and writes one order.confirmed', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const first = await kit.rest('POST', `/orders/confirm/${order.codOrderId}`);
    const second = await kit.rest('POST', `/orders/confirm/${order.codOrderId}`);

    // Assert
    expect(statusesOf([first, second])).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.status_changed', 'order.confirmed']);
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Confirmed/staff']);
    const rows = await kit
      .http()
      .sql<{ n: number }>('SELECT count(*)::int AS n FROM activity_log WHERE "entityId" = $1 AND action = $2', [
        order.codOrderId,
        ACTIVITY_ACTIONS.ORDER_STATUS_CHANGED,
      ]);
    expect(rows[0]?.n).toBe(1);
  });

  it('carries a check warning in the answer, and refuses a blocked or failed check without moving', async () => {
    // Arrange
    const [warned, blocked, failed] = [await kit.place(store()), await kit.place(store()), await kit.place(store())];
    verdicts.set(warned.codOrderId, { kind: 'warn', message: 'Low stock', lines: ['line-1'] });
    verdicts.set(blocked.codOrderId, { kind: 'block', reason: 'stock.out' });
    verdicts.set(failed.codOrderId, 'throw');
    await kit.http().asOwner(a());

    // Act
    const answers = await Promise.all(
      [warned, blocked, failed].map((order) => kit.rest('POST', `/orders/confirm/${order.codOrderId}`)),
    );

    // Assert
    expect(statusesOf(answers)).toEqual([200, 422, 422]);
    expect(fieldsOf(answers[0] ?? { status: 0, body: {} })['warnings']).toEqual([
      { checkId: 'test-check', message: 'Low stock', lines: ['line-1'] },
    ]);
    expect(answers.slice(1).map((answer) => [fieldsOf(answer)['code'], fieldsOf(answer)['reason']])).toEqual([
      ['order-ops.confirm-blocked', 'stock.out'],
      ['order-ops.confirm-blocked', 'order-ops.pre-confirm-check-failed'],
    ]);
    // A failed check reads as a sentence, never its catalogue id.
    expect(fieldsOf(answers[2] ?? { status: 0, body: {} })['message']).toMatch(/could not run/);
    expect(await kit.rowOf(blocked.codOrderId)).toMatchObject({ status: 'Pending' });
    expect(await kit.rowOf(failed.codOrderId)).toMatchObject({ status: 'Pending' });
  });

  it('schedules a callback the Scheduled list finds, and refuses a date in the past', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const scheduleDate = tomorrow();

    // Act
    const past = await kit.rest('POST', `/orders/schedule/${order.codOrderId}`, {
      scheduleDate: '2020-01-01T00:00:00Z',
    });
    const scheduled = await kit.rest('POST', `/orders/schedule/${order.codOrderId}`, { scheduleDate });
    const listed = await kit.http().orders.codOrders({ status: 'Scheduled' });

    // Assert
    expect(past.status).toBe(400);
    expect(fieldsOf(scheduled)).toMatchObject({ status: 'scheduled', scheduledAt: scheduleDate });
    expect(listed.items.map((item) => item.id)).toContain(order.codOrderId);
  });

  it('sets a custom order status by name with its colour, and refuses a label or an unknown name', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const status = fieldsOf(await kit.http().rest('POST', '/custom-status', { name: 'Called twice', color: 'amber' }));
    await kit.http().rest('POST', '/custom-status', { name: 'Fragile', color: 'red', kind: 'label' });

    // Act
    const set = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'Called twice' });
    const label = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'Fragile' });
    const unknown = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'dispatched' });
    const held = await kit.rowOf(order.codOrderId);
    const confirmed = await kit.rest('POST', `/orders/confirm/${order.codOrderId}`);
    const timeline = fieldsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/timeline`));

    // Assert
    expect(fieldsOf(set)['customStatus']).toEqual({ id: status['id'], name: 'Called twice', color: 'amber' });
    expect(statusesOf([label, unknown])).toEqual([422, 422]);
    expect(held).toMatchObject({ status: 'Pending', customStatusId: status['id'] });
    // A label set while pending is stale once the order moves (D4126).
    expect(fieldsOf(confirmed)).toMatchObject({ status: 'confirmed', customStatus: null });
    expect(timeline['events']).toEqual([
      expect.objectContaining({ kind: 'edit', to: null, actorKind: 'staff', changedFields: ['customStatusId'] }),
      expect.objectContaining({ kind: 'status', from: 'pending', to: 'confirmed', changedFields: [] }),
    ]);
  });

  it('trusts the device once through the outbox however often asked, and refuses an order with no device', async () => {
    // Arrange
    const [order, deviceless] = [await kit.place(store()), await kit.place(store())];
    await kit.http().sql('UPDATE cod_order SET "deviceId" = NULL WHERE id = $1', [deviceless.codOrderId]);
    await kit.http().asOwner(a());

    // Act
    const trusted = await kit.rest('POST', `/orders/${order.codOrderId}/trust-device`);
    const again = await kit.rest('POST', `/orders/${order.codOrderId}/trust-device`);
    const refused = await kit.rest('POST', `/orders/${deviceless.codOrderId}/trust-device`);

    // Assert
    expect(statusesOf([trusted, again, refused])).toEqual([200, 200, 422]);
    expect(again.body).toEqual(trusted.body);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'device.trusted']);
    expect(await kit.topicsOf(deviceless.codOrderId)).toEqual(['order.placed']);
  });

  it('flags a pending order as spam only, with no event, and refuses a confirmed one', async () => {
    // Arrange
    const [pending, confirmed] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    await kit.rest('POST', `/orders/confirm/${confirmed.codOrderId}`);

    // Act
    const marked = await kit.rest('POST', `/orders/${pending.codOrderId}/mark-spam`);
    const refused = await kit.rest('POST', `/orders/${confirmed.codOrderId}/mark-spam`);

    // Assert
    expect([marked.status, fieldsOf(marked)['isSpam']]).toEqual([200, true]);
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([409, 'order-ops.order-not-pending']);
    expect(await kit.rowOf(pending.codOrderId)).toMatchObject({ status: 'Pending', isSpam: true });
    expect(await kit.topicsOf(pending.codOrderId)).toEqual(['order.placed']);
  });

  it('ends the spam mark of an order that is confirmed, and of one a member says is not spam', async () => {
    // Arrange
    const [confirmed, cleared] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    for (const order of [confirmed, cleared]) await kit.rest('POST', `/orders/${order.codOrderId}/mark-spam`);

    // Act
    await kit.rest('POST', `/orders/confirm/${confirmed.codOrderId}`);
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const refused = await kit.rest('POST', `/orders/${cleared.codOrderId}/unmark-spam`);
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.spam.unmark']);
    const answer = await kit.rest('POST', `/orders/${cleared.codOrderId}/unmark-spam`);

    // Assert
    expect([refused.status, answer.status, fieldsOf(answer)['isSpam']]).toEqual([403, 200, false]);
    expect(await kit.rowOf(confirmed.codOrderId)).toMatchObject({ status: 'Confirmed', isSpam: false });
    expect(await kit.rowOf(cleared.codOrderId)).toMatchObject({ status: 'Pending', isSpam: false });
  });

  it('runs the same actions as GraphQL mutations', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const id = order.codOrderId;

    // Act
    const confirmed = await kit.gql(`mutation ($id: String!) { confirmCodOrder(id: $id) { ${RESULT_FIELDS} } }`, {
      id,
    });
    const cancelled = await kit.gql(
      `mutation ($id: String!) { cancelCodOrder(id: $id, input: { note: "Called off" }) { ${RESULT_FIELDS} } }`,
      { id },
    );
    const unknown = await kit.gql(`mutation { confirmCodOrder(id: "999999999") { id } }`, {});

    // Assert
    expect(confirmed.data?.['confirmCodOrder']).toMatchObject({ id, status: 'confirmed', warnings: [] });
    expect(cancelled.data?.['cancelCodOrder']).toMatchObject({ id, status: 'canceled', cancelReasonId: null });
    expect(unknown.code).toBe('order-ops.order-not-found');
    expect(await kit.rowOf(id)).toMatchObject({ status: 'Cancelled', cancelNote: 'Called off', cancelSource: 'staff' });
  });

  it('refuses a write that does not say JSON, with or without a body, so a cross-site form cannot send it (CSRF)', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const typed = (method: 'POST' | 'PATCH', path: string, contentType: string, body?: unknown) =>
      kit.http().rest(method, path, body, { 'Content-Type': contentType });

    // Act
    const answers = [
      // The sweep's exploit: a body-less cross-site POST with no type (the test client's JSON default blanked).
      await typed('POST', `/orders/confirm/${order.codOrderId}`, ''),
      await typed('POST', `/orders/confirm/${order.codOrderId}`, 'application/x-www-form-urlencoded'),
      await typed('POST', `/orders/${order.codOrderId}/mark-spam`, 'text/plain'),
      await typed('PATCH', `/orders/${order.codOrderId}`, 'text/plain', { status: 'confirmed' }),
    ];

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual(
      Array.from({ length: 4 }, () => [415, REQUEST_ERROR_CODES.JSON_REQUIRED]),
    );
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending', isSpam: false });
  });
});
