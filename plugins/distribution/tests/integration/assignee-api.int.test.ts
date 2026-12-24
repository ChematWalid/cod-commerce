import { randomBytes } from 'node:crypto';
import { ACTIVITY_ACTIONS, DISTRIBUTION_ROUTES as R, type PermissionKey, vendurePermissionName } from '@cod/shared';
import {
  type BusinessFixture,
  createMember,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  type TwoBusinesses,
} from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TeamKit } from '../../../team/tests/integration/team-kit';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import { distributionApiKit, fieldsOf, type RestAnswer } from './distribution-api-kit';
import { distributionTestEnvironment, type TestMember } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const TEST_TIMEOUT_MS = 120_000;
const { server, adminClient } = distributionTestEnvironment(958);

const MANAGER: readonly PermissionKey[] = ['orders.view', 'orders.edit', 'orders.view-all'];

let fixtures: TwoBusinesses;
let kit: ReturnType<typeof distributionApiKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = distributionApiKit(server.app, adminClient, 958_000);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const assign = (orderIds: readonly string[], assigneeId: string | null) =>
  kit.rest('POST', R.assignee, { orderIds, assigneeId });
const outcomesOf = (answer: RestAnswer): string[] =>
  (fieldsOf(answer)['results'] as { outcome: string }[]).map((row) => row.outcome);
const columnsOf = async (codOrderId: string) => {
  const [row] = await kit.sql<{ assigneeId: string | null; assignedAt: Date | null; hops: number; flagged: boolean }>(
    `SELECT "assigneeId"::text AS "assigneeId", "assignedAt", "assignmentHops" AS hops, "assignmentFlagged" AS flagged
     FROM cod_order WHERE id = $1`,
    [codOrderId],
  );
  return row;
};
const orderIn = async (business: BusinessFixture, storeIndex = 0, assigneeId: string | null = null) => {
  const { id } = await kit.seedOrder(business, business.stores[storeIndex] ?? business.stores[0]);
  if (assigneeId !== null) {
    await kit.sql(`UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = now() WHERE id = $1`, [id, assigneeId]);
  }
  return id;
};

/**
 * Signs in as a member holding `orders.view` and `orders.edit` on both stores of `business` but `orders.view-all` on
 * the first only: assigned-only on the second (R1). Stock Vendure roles, one per store channel, as the superadmin.
 */
async function mixedReachMember(business: BusinessFixture): Promise<TestMember> {
  const code = `mix-${randomBytes(4).toString('hex')}`;
  const names = (keys: readonly PermissionKey[]) => keys.map(vendurePermissionName);
  const [first, second] = business.stores;
  const credentials = await createMember(server.app, adminClient, {
    code,
    business,
    store: second,
    permissions: names(['orders.view', 'orders.edit']),
  });
  // A second administrator only carries the first store's role, which the member then also holds.
  const lender = await createMember(server.app, adminClient, {
    code: `${code}-all`,
    business,
    store: first,
    permissions: names(MANAGER),
  });
  await kit.sql(
    `INSERT INTO user_roles_role ("userId", "roleId")
     SELECT member."userId", lent."roleId" FROM administrator member, user_roles_role lent
     JOIN administrator lender ON lender."userId" = lent."userId"
     WHERE member."emailAddress" = $1 AND lender."emailAddress" = $2`,
    [credentials.email, lender.email],
  );
  const team = new TeamKit(server.app, adminClient);
  await team.signIn(credentials, business.stores[0]);
  return { administratorId: String(await team.administratorIdOf(credentials.email)), memberId: '' };
}

/** P4.S4 Task 6 (D4401, D4416, R1, R3): `POST /orders/assignee`. */
describe('POST /orders/assignee', () => {
  it(
    'lets a manager assign one order: reason manual, a staff row, hops and flag reset, one activity row',
    async () => {
      // Arrange
      const { a } = fixtures;
      const target = await kit.member(a, ['orders.view']);
      const order = await orderIn(a);
      await kit.sql(`UPDATE cod_order SET "assignmentHops" = 2, "assignmentFlagged" = true WHERE id = $1`, [order]);
      const caller = await kit.asMember(a, MANAGER);
      const before = await kit.activityCount(a, ACTIVITY_ACTIONS.ORDER_UPDATED);

      // Act
      const answer = await assign([order], target.administratorId);

      // Assert
      expect(answer).toEqual({ status: 200, body: { results: [{ orderId: order, outcome: 'assigned' }] } });
      expect(await columnsOf(order)).toMatchObject({ assigneeId: target.administratorId, hops: 0, flagged: false });
      const { events } = await kit.assignmentOf(order);
      expect(events).toEqual([
        {
          actorKind: 'staff',
          payload: {
            fromAssigneeId: null,
            toAssigneeId: target.administratorId,
            how: 'manual',
            reason: 'manual',
            ruleId: null,
            hop: null,
          },
        },
      ]);
      const [actor] = await kit.sql<{ actorId: number }>(
        `SELECT "actorId" FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment'`,
        [order],
      );
      expect(String(actor?.actorId)).toBe(caller.administratorId);
      expect(await kit.activityCount(a, ACTIVITY_ACTIONS.ORDER_UPDATED)).toBe(before + 1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "answers a bulk per order: B's is not-found, a delivered one refused; the same assignee again is unchanged",
    async () => {
      // Arrange
      const { a, b } = fixtures;
      const owner = await kit.ownerId(a);
      const first = await orderIn(a);
      const second = await orderIn(a, 1);
      const foreign = await orderIn(b);
      const finished = await orderIn(a);
      await kit.sql(`UPDATE cod_order SET "status" = 'Delivered' WHERE id = $1`, [finished]);
      await kit.asOwner(a);

      // Act
      const bulk = await assign([first, second, foreign, finished], owner);
      const again = await assign([first], owner);

      // Assert
      expect(outcomesOf(bulk)).toEqual(['assigned', 'assigned', 'not-found', 'refused']);
      expect(await columnsOf(finished)).toMatchObject({ assigneeId: null, assignedAt: null });
      expect(outcomesOf(again)).toEqual(['unchanged']);
      expect((await kit.assignmentOf(first)).events).toHaveLength(1);
      expect(await columnsOf(foreign)).toMatchObject({ assigneeId: null, assignedAt: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'answers unchanged when it unassigns an order never assigned: no stamp and no timeline row (#586)',
    async () => {
      // Arrange
      const { a } = fixtures;
      const order = await orderIn(a);
      await kit.asOwner(a);

      // Act
      const answer = await assign([order], null);

      // Assert
      expect(outcomesOf(answer)).toEqual(['unchanged']);
      expect(await columnsOf(order)).toMatchObject({ assigneeId: null, assignedAt: null });
      expect((await kit.assignmentOf(order)).events).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'unassigns with reason unassigned and stamps assignedAt',
    async () => {
      // Arrange
      const { a } = fixtures;
      const order = await orderIn(a, 0, await kit.ownerId(a));
      await kit.asOwner(a);

      // Act
      const answer = await assign([order], null);

      // Assert
      expect(outcomesOf(answer)).toEqual(['assigned']);
      expect((await columnsOf(order))?.assignedAt).toBeInstanceOf(Date);
      expect((await kit.assignmentOf(order)).events.map((event) => event.payload['reason'])).toEqual(['unassigned']);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'refuses with 403 a member without orders.edit, and one with orders.edit but no orders.view-all anywhere (R1)',
    async () => {
      // Arrange
      const { a } = fixtures;
      const order = await orderIn(a);

      // Act
      await kit.asMember(a, ['orders.view', 'orders.view-all']);
      const noEdit = await assign([order], null);
      const assignedOnly = await kit.asMember(a, ['orders.view', 'orders.edit']);
      await kit.sql(`UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1`, [order, assignedOnly.administratorId]);
      const own = await assign([order], null);

      // Assert
      expect([noEdit.status, own.status]).toEqual([403, 403]);
      expect((await columnsOf(order))?.assigneeId).toBe(assignedOnly.administratorId);
      expect((await kit.assignmentOf(order)).events).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "gives a caller with orders.view-all on one store assigned there, refused for their own order and not-found for another's on the assigned-only store",
    async () => {
      // Arrange
      const { a } = fixtures;
      const owner = await kit.ownerId(a);
      const caller = await mixedReachMember(a);
      const managed = await orderIn(a, 0);
      const own = await orderIn(a, 1, caller.administratorId);
      const others = await orderIn(a, 1, owner);

      // Act
      const answer = await assign([managed, own, others], owner);

      // Assert
      expect(outcomesOf(answer)).toEqual(['assigned', 'refused', 'not-found']);
      expect((await columnsOf(own))?.assigneeId).toBe(caller.administratorId);
      expect((await kit.assignmentOf(own)).events).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'accepts a paused member at their limit, and refuses an order whose store the target does not see (R3)',
    async () => {
      // Arrange
      const { a } = fixtures;
      const paused = await kit.member(a, ['orders.view']);
      await kit.sql('UPDATE team_member SET "receivingOrders" = false WHERE id = $1', [paused.memberId]);
      await kit.setLimit(paused, 1);
      await kit.holding(a, paused, 1);
      const firstStoreOnly = await kit.member(a, ['orders.view'], [a.stores[0]]);
      const [first, second, third] = [await orderIn(a, 0), await orderIn(a, 1), await orderIn(a, 0)];
      await kit.asOwner(a);

      // Act
      const toPaused = await assign([first], paused.administratorId);
      const toLimited = await assign([second, third], firstStoreOnly.administratorId);

      // Assert
      expect(outcomesOf(toPaused)).toEqual(['assigned']);
      expect(outcomesOf(toLimited)).toEqual(['refused', 'assigned']);
      expect(await columnsOf(second)).toMatchObject({ assigneeId: null, assignedAt: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'answers 422 before any write for a removed member, a member of B and an unknown id',
    async () => {
      // Arrange
      const { a, b } = fixtures;
      const removed = await kit.member(a, ['orders.view']);
      await kit.sql('UPDATE team_member SET "removedAt" = now() WHERE id = $1', [removed.memberId]);
      const foreign = await kit.member(b, ['orders.view']);
      const order = await orderIn(a);
      await kit.asOwner(a);

      // Act
      const answers = await Promise.all([
        assign([order], removed.administratorId),
        assign([order], foreign.administratorId),
        assign([order], '999999'),
        kit.rest('POST', R.assignee, { orderIds: [order, order], assigneeId: null }),
      ]);

      // Assert
      expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
        [422, C.ASSIGNEE_NOT_ELIGIBLE],
        [422, C.ASSIGNEE_NOT_ELIGIBLE],
        [422, C.ASSIGNEE_NOT_ELIGIBLE],
        [422, C.INVALID_INPUT],
      ]);
      expect(await columnsOf(order)).toMatchObject({ assigneeId: null, assignedAt: null });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "lets B's owner change none of A's orders",
    async () => {
      // Arrange
      const { a, b } = fixtures;
      const order = await orderIn(a, 0, await kit.ownerId(a));
      await kit.asOwner(b);

      // Act
      const answer = await assign([order], await kit.ownerId(b));

      // Assert
      expect(outcomesOf(answer)).toEqual(['not-found']);
      expect((await columnsOf(order))?.assigneeId).toBe(await kit.ownerId(a));
    },
    TEST_TIMEOUT_MS,
  );
});
