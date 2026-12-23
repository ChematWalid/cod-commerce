import { type PermissionKey, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { type ActionRoute, trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(978, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

const ROUTES: readonly ActionRoute[] = ['undispatch', 'validate', 'refresh'];
const ASSIGNED_ONLY: readonly PermissionKey[] = ['orders.view', 'orders.dispatch', 'tracking.view'];
const EVERY_ORDER: readonly PermissionKey[] = [...ASSIGNED_ONLY, 'orders.view-all'];

const notFound = (id: string) => ({ batchId: null, results: [{ id, status: 'failed', code: C.NOT_FOUND }] });

describe('who may ask carriers about parcels (P5.S2, D5216)', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['finds', 'idempotent'] as const)(
    "finds none of business A's orders or batches for business B, and changes nothing (%s)",
    async (kind) => {
      // Arrange
      const { id, order, parcelId } = await kit.dispatched(kind, true);
      const mine = await kit.dispatched();
      const { batchId } = await kit.asked('refresh', mine.id);
      await kit.api().asOwner(suite.fixtures.b);

      // Act
      const answers = [];
      for (const route of ROUTES) answers.push(await kit.asked(route, id));
      const polled = await kit.poll(batchId);

      // Assert
      expect(answers).toEqual(ROUTES.map(() => notFound(id)));
      expect([polled.status, polled.body['code']]).toEqual([404, C.BATCH_NOT_FOUND]);
      expect(await kit.actionsOf(parcelId)).toEqual([]);
      expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingStatus: 'awaiting-validation' });
    },
  );

  it('reaches only their own orders for a member without orders.view-all, on every route', async () => {
    // Arrange
    const { id, order } = await kit.dispatched('finds', true);
    const member = await kit.api().member(suite.fixtures.a, ASSIGNED_ONLY);
    await kit.api().team.signIn(member, suite.fixtures.a.stores[0]);
    const assign = (to: string | null) =>
      kit.api().sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [order.codOrderId, to]);

    // Act
    const unassigned = [];
    for (const route of ROUTES) unassigned.push(await kit.asked(route, id));
    await assign(String(member.administratorId));
    const { batchId, results } = await kit.asked('undispatch', id);
    const polled = await kit.poll(batchId);
    await assign(null);
    const afterwards = await kit.poll(batchId);

    // Assert
    expect(unassigned).toEqual(ROUTES.map(() => notFound(id)));
    expect(results).toEqual([{ id, status: 'open' }]);
    expect(polled.body).toEqual({ batchId, results });
    expect([afterwards.status, afterwards.body]).toEqual([200, { batchId, results: [] }]);
  });

  it("finds no order of a store the member does not hold, nor another member's batch", async () => {
    // Arrange
    const { id } = await kit.dispatched('finds', true);
    const { batchId } = await kit.asked('refresh', id);
    await kit.api().asMember(suite.fixtures.a, EVERY_ORDER, [suite.fixtures.a.stores[1]]);

    // Act
    const elsewhere = [];
    for (const route of ROUTES) elsewhere.push(await kit.asked(route, id));
    await kit.api().asMember(suite.fixtures.a, EVERY_ORDER);
    const polled = await kit.poll(batchId);

    // Assert
    expect(elsewhere).toEqual(ROUTES.map(() => notFound(id)));
    expect([polled.status, polled.body['code']]).toEqual([404, C.BATCH_NOT_FOUND]);
  });

  it('asks each route for its own permission, and refuses a body it cannot read', async () => {
    // Arrange
    const { id } = await kit.dispatched('finds', true);
    const invalid = [
      await kit.ask('undispatch', []),
      await kit.ask('undispatch', [id, id]),
      await kit.ask(
        'undispatch',
        Array.from({ length: 101 }, (_, index) => String(index + 1)),
      ),
    ];
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.view-all', 'tracking.view']);

    // Act
    const statuses = [];
    for (const route of ROUTES) statuses.push((await kit.ask(route, [id])).status);

    // Assert
    expect(invalid.map(({ status, body }) => [status, body['code']])).toEqual(
      invalid.map(() => [422, C.INVALID_INPUT]),
    );
    expect(statuses).toEqual([403, 403, 202]);
  });
});
