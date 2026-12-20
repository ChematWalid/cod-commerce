import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { distributionKit, distributionTestEnvironment, type TestMember } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const SETUP_TIMEOUT_MS = 180_000;
const TEST_TIMEOUT_MS = 60_000;
const ORDERS_AT_ONCE = 20;
const LIMIT = 5;
const { server, adminClient } = distributionTestEnvironment(962);

let fixtures: TwoBusinesses;
let kit: ReturnType<typeof distributionKit>;
let members: TestMember[];

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = distributionKit(server.app, adminClient, 962_000);
}, BOOT_TIMEOUT_MS);

beforeAll(async () => {
  const { a } = fixtures;
  members = [];
  for (let index = 0; index < 3; index += 1) members.push(await kit.member(a, ['orders.view']));
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

/** Places `ORDERS_AT_ONCE` orders and delivers them all at once, each in its own transaction (D4410, M10). */
async function placeAtOnce(): Promise<string[]> {
  const { a } = fixtures;
  const ids: string[] = [];
  for (let index = 0; index < ORDERS_AT_ONCE; index += 1) ids.push((await kit.seedOrder(a, a.stores[0])).id);
  await Promise.all(ids.map((id) => kit.deliver(a, id)));
  return ids;
}

/** How many of `ids` each member holds, in `members` order, and how many no one holds. */
async function spreadOf(ids: readonly string[]): Promise<{ held: number[]; unassigned: number }> {
  const assignees = await Promise.all(ids.map(async (id) => (await kit.assignmentOf(id)).assigneeId));
  return {
    held: members.map(({ administratorId }) => assignees.filter((assignee) => assignee === administratorId).length),
    unassigned: assignees.filter((assignee) => assignee === null).length,
  };
}

/** Review focus 1: twenty orders at once never push a member past their limit, nor skip a turn. */
describe('twenty orders placed at once', () => {
  it(
    'assign exactly ten when the only two members are limited to five, and nobody passes five',
    async () => {
      // Arrange
      const { a } = fixtures;
      const [left, right] = members as [TestMember, TestMember, TestMember];
      await kit.onlyReceiving(a, [left, right]);
      await kit.setLimit(left, LIMIT);
      await kit.setLimit(right, LIMIT);
      await kit.useMode(a, 'evenly');

      // Act
      const ids = await placeAtOnce();

      // Assert
      expect(await spreadOf(ids)).toEqual({ held: [LIMIT, LIMIT, 0], unassigned: ORDERS_AT_ONCE - 2 * LIMIT });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'in turn give three members 7, 7 and 6',
    async () => {
      // Arrange
      const { a } = fixtures;
      await kit.onlyReceiving(a, members);
      await kit.useMode(a, 'in-turn');

      // Act
      const ids = await placeAtOnce();

      // Assert
      expect(await spreadOf(ids)).toEqual({ held: [7, 7, 6], unassigned: 0 });
    },
    TEST_TIMEOUT_MS,
  );
});
