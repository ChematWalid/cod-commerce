import {
  ACTIVITY_ACTIONS,
  type AssignmentSettings,
  DISTRIBUTION_DEFAULTS,
  DISTRIBUTION_ROUTES as R,
} from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import { distributionApiKit, fieldsOf } from './distribution-api-kit';
import { distributionTestEnvironment } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const TEST_TIMEOUT_MS = 120_000;
const { server, adminClient } = distributionTestEnvironment(963);

let fixtures: TwoBusinesses;
let fresh: TwoBusinesses;
let kit: ReturnType<typeof distributionApiKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  fresh = await createTwoBusinesses(adminClient);
  kit = distributionApiKit(server.app, adminClient, 963_000);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const EVENLY: AssignmentSettings = { ...DISTRIBUTION_DEFAULTS, mode: 'evenly', reclaimMinutes: 30, maxHops: 2 };
const pointerOf = async (businessId: string): Promise<string | null> => {
  const [row] = await kit.sql<{ turnPointer: string | null }>(
    'SELECT "turnPointer" FROM assignment_settings WHERE "businessId" = $1',
    [businessId],
  );
  return row?.turnPointer ?? null;
};

const save = async (settings: object) => {
  const read = await kit.rest('GET', R.settings);
  return kit.rest('PUT', R.settings, { ...settings, expectedUpdatedAt: fieldsOf(read)['updatedAt'] ?? null });
};

/** P4.S4 Task 5 (D4401, D4405, D4417): the settings routes. */
describe('GET and PUT /orders/assignment-settings', () => {
  it(
    'lets orders.view read the defaults before the first save, and refuses a member without it',
    async () => {
      // Arrange
      const { b } = fixtures;
      await kit.asMember(b, ['orders.view']);

      // Act
      const allowed = await kit.rest('GET', R.settings);
      await kit.asMember(b, ['team.members.view']);
      const denied = await kit.rest('GET', R.settings);

      // Assert
      expect(allowed).toEqual({ status: 200, body: { ...DISTRIBUTION_DEFAULTS, updatedAt: null } });
      expect(denied.status).toBe(403);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'saves for store.settings.edit on every store with one activity row each time, and keeps the in-turn pointer',
    async () => {
      // Arrange
      const { a } = fixtures;
      const owner = await kit.ownerId(a);
      await kit.asMember(a, ['store.settings.edit', 'orders.view']);
      const first = await save(EVENLY);
      await kit.sql('UPDATE assignment_settings SET "turnPointer" = $2 WHERE "businessId" = $1', [a.businessId, owner]);

      // Act
      const second = await save({ ...EVENLY, mode: 'in-turn' });
      const same = await save({ ...EVENLY, mode: 'in-turn' });
      const read = await kit.rest('GET', R.settings);
      const late = { ...EVENLY, expectedUpdatedAt: fieldsOf(second)['updatedAt'] };
      const atOnce = await Promise.all([3, 4].map((maxHops) => kit.rest('PUT', R.settings, { ...late, maxHops })));

      // Assert
      expect([first.status, second.status, same.status]).toEqual([200, 200, 200]);
      expect(read.body).toMatchObject({ ...EVENLY, mode: 'in-turn' });
      expect(atOnce.map(({ status }) => status).toSorted()).toEqual([200, 409]);
      expect(atOnce.map((answer) => fieldsOf(answer)['code'])).toContain(C.OUTDATED);
      expect(await pointerOf(a.businessId)).toBe(owner);
      expect(await kit.activityCount(a, ACTIVITY_ACTIONS.ASSIGNMENT_SETTINGS_UPDATED)).toBe(3);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'refuses a member holding store.settings.edit on one store of two, and changes nothing',
    async () => {
      // Arrange
      const { a } = fixtures;
      await kit.asOwner(a);
      const before = await kit.rest('GET', R.settings);
      await kit.asMember(a, ['store.settings.edit', 'orders.view'], [a.stores[0]]);

      // Act
      const denied = await save({ ...EVENLY, mode: 'nobody' });
      const after = await kit.rest('GET', R.settings);

      // Assert
      expect(denied.status).toBe(403);
      expect(after.body).toEqual(before.body);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "answers 422 for a reclaim time beyond the week's working minutes and for a body the schema refuses",
    async () => {
      // Arrange
      const { b } = fixtures;
      await kit.asOwner(b);
      const oneHourWeek = {
        ...DISTRIBUTION_DEFAULTS.workingHours,
        week: DISTRIBUTION_DEFAULTS.workingHours.week.map(({ day }) => ({
          day,
          ranges: day === 1 ? [{ start: '09:00', end: '10:00' }] : [],
        })),
      };

      // Act
      const answers = await Promise.all([
        save({ ...EVENLY, reclaimMinutes: 61, workingHours: oneHourWeek }),
        save({ ...EVENLY, mode: 'everyone' }),
        save({ ...EVENLY, maxHops: 0 }),
        save({ ...EVENLY, turnPointer: '1' }),
      ]);

      // Assert
      expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
        [422, C.RECLAIM_EXCEEDS_WEEK],
        [422, C.INVALID_INPUT],
        [422, C.INVALID_INPUT],
        [422, C.INVALID_INPUT],
      ]);
      expect(fieldsOf(answers[0])['message']).toEqual(expect.any(String));
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "never shows or changes another business's settings",
    async () => {
      // Arrange
      const { a, b } = fresh;
      await kit.asOwner(a);
      await save(EVENLY);

      // Act
      await kit.asOwner(b);
      const readByB = await kit.rest('GET', R.settings);
      await save({ ...EVENLY, mode: 'in-turn' });
      await kit.asOwner(a);
      const readByA = await kit.rest('GET', R.settings);

      // Assert
      expect(readByB.body).toMatchObject(DISTRIBUTION_DEFAULTS);
      expect(readByA.body).toMatchObject(EVENLY);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'answers 409 settings-invalid for a stored row that no longer parses, on the settings and the summary, until a save',
    async () => {
      // Arrange
      const { a } = await createTwoBusinesses(adminClient);
      await kit.asOwner(a);
      await save(EVENLY);
      await kit.sql(`UPDATE assignment_settings SET "workingHours" = '{}'::jsonb WHERE "businessId" = $1`, [
        a.businessId,
      ]);

      // Act
      const settings = await kit.rest('GET', R.settings);
      const summary = await kit.rest('GET', R.summary);
      const saved = await save(EVENLY);
      const read = await kit.rest('GET', R.settings);

      // Assert
      expect([settings, summary].map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
        [409, C.SETTINGS_INVALID],
        [409, C.SETTINGS_INVALID],
      ]);
      expect(fieldsOf(settings)['message']).not.toBe(C.SETTINGS_INVALID);
      expect(saved.status).toBe(200);
      expect(read).toMatchObject({ status: 200, body: EVENLY });
    },
    TEST_TIMEOUT_MS,
  );
});

/** P4.S4 Task 5 (D4408, M8) and D4424: the summary every picker reads, within the caller's orders.view-all stores. */
describe('GET /orders/assignment-settings/summary', () => {
  it(
    'needs team.members.view and orders.view-all on the active store',
    async () => {
      // Arrange
      const { b } = fixtures;
      await kit.asMember(b, ['orders.view', 'orders.view-all']);

      // Act
      const noMembers = await kit.rest('GET', R.summary);
      await kit.asMember(b, ['orders.view', 'team.members.view']);
      const noViewAll = await kit.rest('GET', R.summary);
      await kit.asMember(b, ['orders.view', 'orders.view-all', 'team.members.view']);
      const allowed = await kit.rest('GET', R.summary);

      // Assert
      expect([noMembers.status, noViewAll.status, allowed.status]).toEqual([403, 403, 200]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'shows a store-limited manager only the members and counts of their orders.view-all stores',
    async () => {
      // Arrange
      const { a } = await createTwoBusinesses(adminClient);
      const [first, second] = a.stores;
      const both = await kit.member(a, ['orders.view']);
      const firstOnly = await kit.member(a, ['orders.view'], [first]);
      const secondOnly = await kit.member(a, ['orders.view'], [second]);
      await kit.holding(a, both, 1);
      const elsewhere = await kit.seedOrder(a, second);
      await kit.sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [elsewhere.id, both.administratorId]);
      const flaggedElsewhere = await kit.seedOrder(a, second);
      await kit.sql('UPDATE cod_order SET "assignmentFlagged" = true WHERE id = $1', [flaggedElsewhere.id]);
      await kit.seedOrder(a, second);
      await kit.seedOrder(a, first);
      await kit.asMember(a, ['orders.view', 'orders.view-all', 'team.members.view'], [first]);

      // Act
      const summary = fieldsOf(await kit.rest('GET', R.summary));

      // Assert
      const members = summary['members'] as Record<string, unknown>[];
      const ids = members.map((row) => row['administratorId']);
      expect(summary).toMatchObject({ unassignedOpen: 1, flagged: 0 });
      expect(ids).toEqual(expect.arrayContaining([both.administratorId, firstOnly.administratorId]));
      expect(ids).not.toContain(secondOnly.administratorId);
      expect(members.find((row) => row['administratorId'] === both.administratorId)).toMatchObject({ openOrders: 1 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "counts each member's open orders and names their state, paused members included, never another business's",
    async () => {
      // Arrange
      const { a, b } = fresh;
      const busy = await kit.member(a, ['orders.view']);
      const paused = await kit.member(a, ['orders.view']);
      const full = await kit.member(a, ['orders.view']);
      const foreign = await kit.member(b, ['orders.view']);
      await kit.holding(a, busy, 2);
      await kit.holding(a, paused, 1);
      await kit.holding(a, full, 1);
      await kit.holding(b, foreign, 4);
      await kit.seedOrder(a, a.stores[0]);
      const flagged = await kit.seedOrder(a, a.stores[0]);
      await kit.sql('UPDATE cod_order SET "assigneeId" = $2, "assignmentFlagged" = true WHERE id = $1', [
        flagged.id,
        busy.administratorId,
      ]);
      await kit.sql('UPDATE team_member SET "receivingOrders" = false WHERE id = $1', [paused.memberId]);
      await kit.setLimit(full, 1);
      await kit.asOwner(a);

      // Act
      const summary = fieldsOf(await kit.rest('GET', R.summary));

      // Assert
      const members = summary['members'] as Record<string, unknown>[];
      const rowOf = (administratorId: string) => members.find((row) => row['administratorId'] === administratorId);
      expect(summary).toMatchObject({ mode: 'evenly', unassignedOpen: 1, flagged: 1 });
      expect(rowOf(busy.administratorId)).toMatchObject({ openOrders: 3, maxOpenOrders: null, state: 'eligible' });
      expect(rowOf(paused.administratorId)).toMatchObject({ openOrders: 1, state: 'paused' });
      expect(rowOf(full.administratorId)).toMatchObject({ openOrders: 1, maxOpenOrders: 1, state: 'at-limit' });
      expect(rowOf(busy.administratorId)?.['memberId']).toBe(busy.memberId);
      expect(rowOf(foreign.administratorId)).toBeUndefined();
    },
    TEST_TIMEOUT_MS,
  );
});
