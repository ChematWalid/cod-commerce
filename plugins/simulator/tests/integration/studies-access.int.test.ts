import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { type PermissionKey, type StudyView } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INPUTS } from '../fakes/studies-world';
import { pathOf, R, type RestAnswer, simulatorKit, simulatorTestEnvironment } from './simulator-kit';

const environment = simulatorTestEnvironment(936, { plugin: RbacPlugin, activityLog: ACTIVITY_LOG_SCHEMA });
const kit = simulatorKit(environment);
const { rest, sql } = kit;
const LAMP = { name: 'Desk lamp', inputs: INPUTS };

const EVERY_KEY: readonly PermissionKey[] = ['finance.study.view', 'finance.study.manage', 'finance.study.delete'];

interface GuardedCall {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly allowed: number;
  readonly send: (studyId: string) => Promise<RestAnswer>;
}

const CALLS: readonly GuardedCall[] = [
  { name: 'list', needs: ['finance.study.view'], allowed: 200, send: () => rest('GET', R.list) },
  { name: 'defaults', needs: ['finance.study.view'], allowed: 200, send: () => rest('GET', R.defaults) },
  { name: 'get', needs: ['finance.study.view'], allowed: 200, send: (id) => rest('GET', pathOf(R.one, id)) },
  { name: 'create', needs: ['finance.study.manage'], allowed: 201, send: () => rest('POST', R.list, LAMP) },
  { name: 'update', needs: ['finance.study.manage'], allowed: 200, send: (id) => rest('PUT', pathOf(R.one, id), LAMP) },
  {
    name: 'duplicate',
    needs: ['finance.study.view', 'finance.study.manage'],
    allowed: 201,
    send: (id) => rest('POST', pathOf(R.duplicate, id), { name: 'Copy' }),
  },
  { name: 'delete', needs: ['finance.study.delete'], allowed: 204, send: (id) => rest('DELETE', pathOf(R.one, id)) },
];

let business: BusinessFixture;
let studyId: string;

const storedStudies = () =>
  sql('SELECT * FROM cod_simulation WHERE "businessId" = $1 ORDER BY id', [business.businessId]);

beforeAll(async () => {
  await environment.server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  ({ a: business } = await createTwoBusinesses(environment.adminClient));
  await kit.asOwner(business);
  studyId = ((await rest('POST', R.list, LAMP)).body as StudyView).id;
});

afterAll(async () => {
  await environment.server.destroy();
});

describe.each(CALLS)('who may $name a study', ({ needs, allowed, send }) => {
  const expectRefused = async (): Promise<void> => {
    const before = await storedStudies();
    const answer = await send(studyId);
    expect(answer.status).toBe(403);
    expect(JSON.stringify(answer.body)).not.toContain('buyPrice');
    expect(await storedStudies()).toEqual(before);
  };

  it('refuses a caller who is not signed in', async () => {
    await kit.asAnonymous(business);
    await expectRefused();
  });

  it.each(needs)('refuses a member holding every study key but %s', async (missing) => {
    await kit.asMember(
      business,
      EVERY_KEY.filter((key) => key !== missing),
    );
    await expectRefused();
  });

  it('refuses a member holding every study key on one store of two', async () => {
    await kit.asMember(business, EVERY_KEY, [business.stores[0]]);
    await expectRefused();
  });

  it('answers a member holding only what it needs, on every store', async () => {
    await kit.asOwner(business);
    const { id } = (await rest('POST', R.list, LAMP)).body as StudyView;
    await kit.asMember(business, needs);

    const answer = await send(id);

    expect(answer.status).toBe(allowed);
  });
});

describe('the activity log of the studies', () => {
  it('names who changed which study, without its name or figures, and has no entry for a refusal', async () => {
    const { b } = await createTwoBusinesses(environment.adminClient);
    const owner = await kit.administratorIdOf(b.owner);
    await kit.asOwner(b);

    const { id } = (await rest('POST', R.list, LAMP)).body as StudyView;
    await rest('PUT', pathOf(R.one, id), { ...LAMP, name: 'Floor lamp' });
    await rest('PUT', pathOf(R.one, id), { ...LAMP, name: 'Floor lamp' });
    const copy = (await rest('POST', pathOf(R.duplicate, id), { name: 'Copy' })).body as StudyView;
    await rest('DELETE', pathOf(R.one, copy.id));
    await rest('DELETE', pathOf(R.one, copy.id));

    const entries = await sql<Record<string, unknown>>(
      `SELECT action, "entityId", "actorAdministratorId", "storeId", diff FROM activity_log
       WHERE "businessId" = $1 AND "entityType" = 'product-study' ORDER BY id`,
      [b.businessId],
    );
    const entry = (action: string, entityId: string) => ({
      action: `finance.product-study.${action}`,
      entityId,
      actorAdministratorId: owner,
      storeId: null,
      diff: {},
    });
    expect(entries).toEqual([
      entry('created', id),
      entry('updated', id),
      entry('duplicated', copy.id),
      entry('deleted', copy.id),
    ]);
  });
});
