import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { describe, expect, it } from 'vitest';
import type { PreConfirmResult } from '../../domain/pre-confirm';
import { type PreConfirmCheckRegistrar, PRE_CONFIRM_CHECKS } from '../../infrastructure/pre-confirm-checks';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(971, 'test-order-pre-confirm', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);
/** What the test check answers per order. */
const verdicts = new Map<string, PreConfirmResult>();

describe('the pre-confirm look-ahead (P4.S1 Task 11, D4105)', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  it('answers no warnings for an order nothing speaks against', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const answer = await kit.http().rest('GET', `/orders/${order.codOrderId}/pre-confirm`);

    // Assert
    expect([answer.status, answer.body]).toEqual([200, { warnings: [] }]);
  });

  it("shows a check's warning and its block, and moves nothing", async () => {
    // Arrange
    suite.app.get<PreConfirmCheckRegistrar>(PRE_CONFIRM_CHECKS).register({
      id: 'test-check',
      check: (_ctx, _scope, order) => Promise.resolve(verdicts.get(order.id) ?? { kind: 'ok' }),
    });
    const [warned, blocked] = [await kit.place(store()), await kit.place(store())];
    verdicts.set(warned.codOrderId, { kind: 'warn', message: 'Low stock', lines: ['line-1'] });
    verdicts.set(blocked.codOrderId, { kind: 'block', reason: 'stock.out' });
    await kit.http().asOwner(a());

    // Act
    const warning = await kit.http().rest('GET', `/orders/${warned.codOrderId}/pre-confirm`);
    const refusal = await kit.gql(
      'query ($id: String!) { codOrderPreConfirm(id: $id) { warnings { checkId } blocked { checkId reason } } }',
      { id: blocked.codOrderId },
    );

    // Assert
    expect(fieldsOf(warning)).toEqual({
      warnings: [{ checkId: 'test-check', message: 'Low stock', lines: ['line-1'] }],
    });
    expect(refusal.data?.['codOrderPreConfirm']).toEqual({
      warnings: [],
      blocked: { checkId: 'test-check', reason: 'stock.out' },
    });
    for (const order of [warned, blocked]) {
      expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
      expect(await kit.eventsOf(order.codOrderId)).toEqual([]);
    }
  });

  it('answers a confirmed order 409 not pending (D4124)', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    await kit.rest('POST', `/orders/confirm/${order.codOrderId}`);

    // Act
    const answer = await kit.http().rest('GET', `/orders/${order.codOrderId}/pre-confirm`);

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([409, 'order-ops.order-not-pending']);
  });

  it('needs orders.confirm', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);

    // Act
    const refused = await kit.http().rest('GET', `/orders/${order.codOrderId}/pre-confirm`);
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.confirm']);
    const allowed = await kit.http().rest('GET', `/orders/${order.codOrderId}/pre-confirm`);

    // Assert
    expect([refused.status, allowed.status]).toEqual([403, 200]);
  });
});
