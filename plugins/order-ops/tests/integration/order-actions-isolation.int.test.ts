import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { OPERATION_REGISTRY, operationKey, ROUTE_REGISTRY, routeKey, type TargetIds } from './endpoint-registry';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(965, 'test-order-actions-isolation', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const FOREIGN_ROUTES = ROUTE_REGISTRY.filter((entry) => entry.foreign === 'not-found');
const FOREIGN_OPERATIONS = OPERATION_REGISTRY.filter((entry) => entry.foreign === 'not-found');

/**
 * Everything of a business an order-ops call could write: orders, counts, timeline, outbox, settings, comments,
 * activity.
 */
const footprintOf = async (business: BusinessFixture) => ({
  ...(await kit.businessRowsOf(business.businessId)),
  settings: await kit.http().sql(
    `SELECT 'reason' AS t, id, name, archived::text AS v FROM cancel_reason WHERE "businessId" = $1
     UNION ALL SELECT 'status', id, name, "isActive"::text FROM custom_status WHERE "businessId" = $1 ORDER BY 1, 2`,
    [business.businessId],
  ),
  comments: await kit
    .http()
    .sql('SELECT id, "deletedAt" FROM order_comment WHERE "businessId" = $1 ORDER BY id', [business.businessId]),
  activity: await kit
    .http()
    .sql('SELECT id FROM activity_log WHERE "businessId" = $1 ORDER BY id', [business.businessId]),
  spam: await kit
    .http()
    .sql('SELECT id, "isSpam", "scheduledAt" FROM cod_order WHERE "businessId" = $1 ORDER BY id', [
      business.businessId,
    ]),
});

/** One business's pending order, cancel reason and custom status, made by its owner. */
async function targetsOf(business: BusinessFixture): Promise<TargetIds> {
  const order = await kit.place(business.stores[0]);
  await kit.http().asOwner(business);
  const reason = await kit.http().rest('POST', '/cancel-reasons', { name: 'Kept', color: 'red' });
  const status = await kit.http().rest('POST', '/custom-status', { name: 'Kept', color: 'red' });
  const comment = await kit.http().rest('POST', `/orders/${order.codOrderId}/comments`, { body: 'Kept' });
  return {
    orderId: order.codOrderId,
    reasonId: String(fieldsOf(reason)['id']),
    statusId: String(fieldsOf(status)['id']),
    commentId: String(fieldsOf(comment)['id']),
  };
}

/** Each business's owner calls every id-naming handler with the other business's ids (ADR 0002). */
describe('order-ops tenant isolation, every handler that names an id', () => {
  const targets = new Map<string, TargetIds>();
  const directions = [
    ['A', 'B'],
    ['B', 'A'],
  ] as const;
  const businessOf = (name: 'A' | 'B'): BusinessFixture => (name === 'A' ? suite.fixtures.a : suite.fixtures.b);
  const idsOf = (name: 'A' | 'B'): TargetIds => targets.get(name) as TargetIds;

  beforeAll(async () => {
    targets.set('A', await targetsOf(suite.fixtures.a));
    targets.set('B', await targetsOf(suite.fixtures.b));
  });

  it.each(directions)(
    "answers %s's owner not found on each of %s's ids over REST, changing nothing",
    async (from, to) => {
      // Arrange
      const before = await footprintOf(businessOf(to));
      await kit.http().asOwner(businessOf(from));

      // Act
      const answers = [];
      for (const entry of FOREIGN_ROUTES) {
        const answer = await kit.http().rest(entry.method, entry.url(idsOf(to)), entry.body?.(idsOf(to)), keyed());
        answers.push([routeKey(entry), answer.status, fieldsOf(answer)['code']]);
      }

      // Assert
      expect(answers).toEqual(FOREIGN_ROUTES.map((entry) => [routeKey(entry), 404, entry.notFound]));
      expect(await footprintOf(businessOf(to))).toEqual(before);
    },
  );

  it.each(directions)(
    "answers %s's owner not found on each of %s's ids over GraphQL, changing nothing",
    async (from, to) => {
      // Arrange
      const before = await footprintOf(businessOf(to));
      await kit.http().asOwner(businessOf(from));

      // Act
      const answers = [];
      for (const entry of FOREIGN_OPERATIONS) {
        const outcome = await kit.gql(entry.document, entry.variables(idsOf(to)));
        answers.push([operationKey(entry), outcome.code]);
      }

      // Assert
      expect(answers).toEqual(FOREIGN_OPERATIONS.map((entry) => [operationKey(entry), entry.notFound]));
      expect(await footprintOf(businessOf(to))).toEqual(before);
    },
  );

  it("lets A's owner act on A's own order through the same call", async () => {
    // Arrange
    await kit.http().asOwner(suite.fixtures.a);
    const confirm = FOREIGN_ROUTES.find((entry) => entry.route === '/orders/confirm/:id');

    // Act
    const answer = await kit.http().rest('POST', confirm?.url(idsOf('A')) ?? '');

    // Assert
    expect([answer.status, fieldsOf(answer)['id']]).toEqual([200, idsOf('A').orderId]);
  });
});
