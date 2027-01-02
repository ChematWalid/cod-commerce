import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ACTIVITY_ACTIONS, DISTRIBUTION_LIMITS, DISTRIBUTION_ROUTES as R, REQUEST_ERROR_CODES } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import { distributionApiKit, fieldsOf, rowsOf } from './distribution-api-kit';
import { distributionTestEnvironment } from './distribution-kit';
import { ruleBody } from './endpoint-registry';

const BOOT_TIMEOUT_MS = 240_000;
const TEST_TIMEOUT_MS = 180_000;
const { server, adminClient } = distributionTestEnvironment(964);

let fixtures: TwoBusinesses;
let fresh: TwoBusinesses;
let kit: ReturnType<typeof distributionApiKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  fresh = await createTwoBusinesses(adminClient);
  kit = distributionApiKit(server.app, adminClient, 964_000);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const ruleUrl = (id: unknown): string => R.rule.replace(':id', String(id));
const READ_LONG_AGO = new Date(0).toISOString();
const updateOf = (rule: Readonly<Record<string, unknown>>, body: object) => ({
  ...body,
  expectedUpdatedAt: rule['updatedAt'] ?? READ_LONG_AGO,
});
const idsOf = (answer: { body: unknown }): unknown[] => rowsOf(answer as never).map((row) => row['id']);
const positionsOf = (answer: { body: unknown }): unknown[] => rowsOf(answer as never).map((row) => row['position']);

/** P4.S4 Task 5 (D4401, D4406, D4417): the rules routes. */
describe('the assignment rules over REST', () => {
  it(
    'lets orders.view read the rules and refuses a member without it',
    async () => {
      // Arrange
      const { b } = fixtures;
      await kit.asMember(b, ['orders.view']);

      // Act
      const allowed = await kit.rest('GET', R.rules);
      await kit.asMember(b, ['store.settings.edit']);
      const denied = await kit.rest('GET', R.rules);

      // Assert
      expect(allowed).toEqual({ status: 200, body: [] });
      expect(denied.status).toBe(403);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'creates, updates, reorders and deletes for store.settings.edit on every store, positions 0..n, one row each',
    async () => {
      // Arrange
      const { a } = fixtures;
      const owner = await kit.ownerId(a);
      await kit.asMember(a, ['store.settings.edit', 'orders.view']);

      // Act
      const created = await Promise.all(
        ['first', 'second', 'third'].map(async (name) => kit.rest('POST', R.rules, ruleBody(owner, name))),
      ).then((answers) =>
        answers.toSorted((x, y) => Number(fieldsOf(x)['position']) - Number(fieldsOf(y)['position'])),
      );
      const [first, second, third] = created.map((answer) => fieldsOf(answer)['id']);
      const update = updateOf(created.map(fieldsOf)[1] ?? {}, { ...ruleBody(owner, 'renamed'), enabled: false });
      const updated = await kit.rest('PUT', ruleUrl(second), update);
      const outdated = await kit.rest('PUT', ruleUrl(second), update);
      const switched = await kit.rest('PATCH', ruleUrl(second), { enabled: true });
      const reordered = await kit.rest('PUT', R.rulesReorder, { ids: [third, first, second] });
      const deleted = await kit.rest('DELETE', ruleUrl(first));
      const listed = await kit.rest('GET', R.rules);

      // Assert
      expect(created.map((answer) => [answer.status, fieldsOf(answer)['position']])).toEqual([
        [201, 0],
        [201, 1],
        [201, 2],
      ]);
      expect(fieldsOf(updated)).toMatchObject({ id: second, name: 'renamed', enabled: false, position: 1 });
      expect([outdated.status, fieldsOf(outdated)['code']]).toEqual([409, C.OUTDATED]);
      expect(fieldsOf(switched)).toMatchObject({ id: second, name: 'renamed', enabled: true, position: 1 });
      expect(idsOf(reordered)).toEqual([third, first, second]);
      expect(deleted).toEqual({ status: 204, body: null });
      expect(idsOf(listed)).toEqual([third, second]);
      expect(positionsOf(listed)).toEqual([0, 1]);
      // The three posts run at once, so which name got position 2 is not fixed: read it from the answer.
      expect(rowsOf(listed)[0]).toMatchObject({
        ...ruleBody(owner, String(created.map((answer) => fieldsOf(answer)['name'])[2])),
        id: third,
        position: 0,
      });
      const counts = await Promise.all(
        [
          ACTIVITY_ACTIONS.ASSIGNMENT_RULE_CREATED,
          ACTIVITY_ACTIONS.ASSIGNMENT_RULE_UPDATED,
          ACTIVITY_ACTIONS.ASSIGNMENT_RULE_REORDERED,
          ACTIVITY_ACTIONS.ASSIGNMENT_RULE_DELETED,
        ].map((action) => kit.activityCount(a, action)),
      );
      expect(counts).toEqual([3, 2, 1, 1]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'refuses every write to a member holding store.settings.edit on one store of two, and changes nothing',
    async () => {
      // Arrange
      const { a } = fixtures;
      const owner = await kit.ownerId(a);
      await kit.asOwner(a);
      const kept = fieldsOf(await kit.rest('POST', R.rules, ruleBody(owner, 'kept')));
      const before = await kit.rest('GET', R.rules);
      await kit.asMember(a, ['store.settings.edit', 'orders.view'], [a.stores[0]]);

      // Act
      const writes = await Promise.all([
        kit.rest('POST', R.rules, ruleBody(owner, 'limited')),
        kit.rest('PUT', ruleUrl(kept['id']), updateOf(kept, ruleBody(owner, 'limited'))),
        kit.rest('PATCH', ruleUrl(kept['id']), { enabled: false }),
        kit.rest('PUT', R.rulesReorder, { ids: idsOf(before).toReversed() }),
        kit.rest('DELETE', ruleUrl(kept['id'])),
      ]);
      const after = await kit.rest('GET', R.rules);

      // Assert
      expect(writes.map((answer) => answer.status)).toEqual([403, 403, 403, 403, 403]);
      expect(after.body).toEqual(before.body);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'answers 422 for a target or store of another business, an invalid body and a reorder that is not every rule',
    async () => {
      // Arrange
      const { a, b } = fixtures;
      const foreignOwner = await kit.ownerId(b);
      const owner = await kit.ownerId(a);
      await kit.asOwner(a);
      const rule = fieldsOf(await kit.rest('POST', R.rules, ruleBody(owner, 'checked')));

      // Act
      const answers = await Promise.all([
        kit.rest('POST', R.rules, ruleBody(foreignOwner)),
        kit.rest('PUT', ruleUrl(rule['id']), updateOf(rule, ruleBody(foreignOwner))),
        kit.rest('POST', R.rules, { ...ruleBody(owner), conditions: { storeIds: [b.stores[0].id] } }),
        kit.rest('POST', R.rules, { ...ruleBody(owner), conditions: { wilayaCodes: ['99'] } }),
        kit.rest('POST', R.rules, { ...ruleBody(owner), conditions: {} }),
        kit.rest('PUT', R.rulesReorder, { ids: [rule['id']] }),
      ]);

      // Assert
      expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
        [422, C.TARGET_UNKNOWN],
        [422, C.TARGET_UNKNOWN],
        [422, C.STORE_UNKNOWN],
        [422, C.INVALID_INPUT],
        [422, C.INVALID_INPUT],
        [422, C.RULE_ORDER_MISMATCH],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "answers 404 for another business's rule id and leaves that rule as it was",
    async () => {
      // Arrange
      const { a, b } = fresh;
      await kit.asOwner(b);
      const foreign = fieldsOf(await kit.rest('POST', R.rules, ruleBody(await kit.ownerId(b), 'theirs')));
      const before = await kit.rest('GET', R.rules);
      await kit.asOwner(a);
      const owner = await kit.ownerId(a);

      // Act
      const answers = await Promise.all([
        kit.rest('PUT', ruleUrl(foreign['id']), updateOf(foreign, ruleBody(owner, 'taken over'))),
        kit.rest('PATCH', ruleUrl(foreign['id']), { enabled: false }),
        kit.rest('DELETE', ruleUrl(foreign['id'])),
        kit.rest('PUT', ruleUrl('not-an-id'), updateOf({}, ruleBody(owner))),
      ]);
      const reorder = await kit.rest('PUT', R.rulesReorder, { ids: [foreign['id']] });
      const listedByA = await kit.rest('GET', R.rules);
      await kit.asOwner(b);
      const after = await kit.rest('GET', R.rules);

      // Assert
      expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
        [404, C.RULE_NOT_FOUND],
        [404, C.RULE_NOT_FOUND],
        [404, C.RULE_NOT_FOUND],
        [404, C.RULE_NOT_FOUND],
      ]);
      expect([reorder.status, fieldsOf(reorder)['code']]).toEqual([422, C.RULE_ORDER_MISMATCH]);
      expect(listedByA.body).toEqual([]);
      expect(after.body).toEqual(before.body);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'holds the cap and the positions against concurrent creates and reorders',
    async () => {
      // Arrange
      const { a } = fresh;
      const owner = await kit.ownerId(a);
      await kit.asOwner(a);
      for (let index = 0; index < DISTRIBUTION_LIMITS.rules - 1; index += 1) {
        await kit.rest('POST', R.rules, ruleBody(owner, `rule ${String(index)}`));
      }

      // Act
      const racing = await Promise.all([
        kit.rest('POST', R.rules, ruleBody(owner, 'racer one')),
        kit.rest('POST', R.rules, ruleBody(owner, 'racer two')),
      ]);
      const ids = idsOf(await kit.rest('GET', R.rules));
      const [forward, backward] = [ids.toReversed(), [...ids.slice(1), ids[0]]];
      await Promise.all([
        kit.rest('PUT', R.rulesReorder, { ids: forward }),
        kit.rest('PUT', R.rulesReorder, { ids: backward }),
      ]);
      const listed = await kit.rest('GET', R.rules);

      // Assert
      expect(racing.map((answer) => answer.status).toSorted()).toEqual([201, 409]);
      expect(racing.map((answer) => fieldsOf(answer)['code'])).toContain(C.RULE_LIMIT);
      expect(ids).toHaveLength(DISTRIBUTION_LIMITS.rules);
      expect(positionsOf(listed)).toEqual(ids.map((_, index) => index));
      expect([forward, backward]).toContainEqual(idsOf(listed));
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'refuses a write that does not say JSON, so a cross-site form cannot send it (CSRF, D4981)',
    async () => {
      // Arrange
      const { b } = fresh;
      const owner = await kit.ownerId(b);
      await kit.asOwner(b);
      // Business b already holds the rule an earlier case made ('theirs'): the refusals must leave the list as it was.
      const before = await kit.rest('GET', R.rules);
      const { port } = (server.app.getHttpServer() as Server).address() as AddressInfo;
      const typed = (contentType: string, body: string) =>
        adminClient.fetch(`http://localhost:${String(port)}${R.rules}`, {
          method: 'POST',
          headers: { 'Content-Type': contentType },
          body,
        });

      // Act
      const form = await typed('application/x-www-form-urlencoded', 'name=csrf');
      const text = await typed('text/plain', JSON.stringify(ruleBody(owner, 'csrf')));
      const listed = await kit.rest('GET', R.rules);

      // Assert
      expect([form.status, text.status]).toEqual([415, 415]);
      expect(((await form.json()) as Record<string, unknown>)['code']).toBe(REQUEST_ERROR_CODES.JSON_REQUIRED);
      expect(listed.body).toEqual(before.body);
    },
    TEST_TIMEOUT_MS,
  );
});
