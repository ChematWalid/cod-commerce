import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import {
  calculateStudy,
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ERROR_CODES,
  SIMULATION_ERROR_CODES as C,
  type StudyView,
} from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INPUTS } from '../fakes/studies-world';
import { pathOf, R, refusalOf, type RestAnswer, simulatorKit, simulatorTestEnvironment } from './simulator-kit';

const environment = simulatorTestEnvironment(938, { plugin: RbacPlugin, activityLog: ACTIVITY_LOG_SCHEMA });
const kit = simulatorKit(environment);
const { rest } = kit;
const LAMP = { name: 'Desk lamp', inputs: INPUTS };
const studyOf = ({ body }: RestAnswer): StudyView => body as StudyView;
let businesses: TwoBusinesses;

beforeAll(async () => {
  await environment.server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  businesses = await createTwoBusinesses(environment.adminClient);
});

afterAll(async () => {
  await environment.server.destroy();
});

describe('the product studies over REST', () => {
  it('saves a study, reopens it with the same results, changes, copies, lists and deletes it', async () => {
    await kit.asOwner(businesses.a);
    const dearer = { name: 'Dearer lamp', inputs: { ...INPUTS, salePrice: 4500 } };

    const created = await rest('POST', R.list, { ...LAMP, name: '  Desk lamp ' });
    const { id } = studyOf(created);
    const reopened = await rest('GET', pathOf(R.one, id));
    const updated = await rest('PUT', pathOf(R.one, id), dearer);
    const copied = await rest('POST', pathOf(R.duplicate, id), { name: 'Copy' });
    const listed = await rest('GET', R.list);
    const deleted = await rest('DELETE', pathOf(R.one, id));
    const gone = await rest('GET', pathOf(R.one, id));

    expect(created.status).toBe(201);
    expect(studyOf(created)).toMatchObject({ ...LAMP, outputs: calculateStudy(INPUTS) });
    expect(reopened).toEqual({ status: 200, body: created.body });
    expect(updated.status).toBe(200);
    expect(studyOf(updated)).toMatchObject({ id, ...dearer, outputs: calculateStudy(dearer.inputs) });
    expect(copied.status).toBe(201);
    expect(studyOf(copied)).toMatchObject({ name: 'Copy', inputs: dearer.inputs });
    expect(listed).toEqual({ status: 200, body: [copied.body, updated.body] });
    expect(deleted).toEqual({ status: 204, body: null });
    expect(refusalOf(gone)).toEqual([404, C.NOT_FOUND]);
  });

  it("starts a new study with the default fees and the business's own newest USD rate", async () => {
    const { a, b } = await createTwoBusinesses(environment.adminClient);
    await kit.asOwner(a);

    const before = await rest('GET', R.defaults);
    await rest('POST', R.list, LAMP);
    await rest('POST', R.list, { ...LAMP, inputs: { ...INPUTS, usdRate: 251.75 } });
    const after = await rest('GET', R.defaults);
    await kit.asOwner(b);
    const ofOther = await rest('GET', R.defaults);

    expect(before).toEqual({ status: 200, body: { returnFee: 200, codFee: 0, usdRate: null } });
    expect(after.body).toEqual({ returnFee: 200, codFee: 0, usdRate: 251.75 });
    expect(ofOther.body).toEqual(before.body);
  });

  it('keeps studies of the same name apart', async () => {
    const { a } = await createTwoBusinesses(environment.adminClient);
    await kit.asOwner(a);
    const first = studyOf(await rest('POST', R.list, LAMP));
    const second = studyOf(await rest('POST', R.list, LAMP));

    await rest('PUT', pathOf(R.one, second.id), { ...LAMP, inputs: { ...INPUTS, salePrice: 4500 } });
    const untouched = await rest('GET', pathOf(R.one, first.id));

    expect(second.id).not.toBe(first.id);
    expect(untouched.body).toEqual(first);
  });

  it('answers a repeated create or copy with the first study, and refuses its key for anything else', async () => {
    const { a } = await createTwoBusinesses(environment.adminClient);
    await kit.asOwner(a);
    const createKey = { [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    const copyKey = { [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    const created = await rest('POST', R.list, LAMP, createKey);
    const copyPath = pathOf(R.duplicate, studyOf(created).id);
    const copied = await rest('POST', copyPath, { name: 'Copy' }, copyKey);

    const createdAgain = await rest('POST', R.list, LAMP, createKey);
    const copiedAgain = await rest('POST', copyPath, { name: 'Copy' }, copyKey);
    const refusals = [
      await rest('POST', R.list, { ...LAMP, name: 'Lamp' }, createKey),
      await rest('POST', copyPath, { name: 'Other' }, copyKey),
      await rest('POST', R.list, LAMP, { [IDEMPOTENCY_KEY_HEADER]: 'not-a-uuid' }),
      await rest('POST', copyPath, { name: 'Copy' }, { [IDEMPOTENCY_KEY_HEADER]: 'not-a-uuid' }),
    ];
    const listed = await rest('GET', R.list);

    expect([createdAgain, copiedAgain]).toEqual([created, copied]);
    expect(refusals.map(refusalOf)).toEqual([
      [422, C.KEY_REUSED],
      [422, C.KEY_REUSED],
      [400, C.KEY_REQUIRED],
      [400, C.KEY_REQUIRED],
    ]);
    expect(listed.body).toEqual([copied.body, created.body]);
  });

  it("saves its own study under a key another business used, and never answers the other's", async () => {
    const { a, b } = await createTwoBusinesses(environment.adminClient);
    const key = { [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    await kit.asOwner(a);
    const theirs = await rest('POST', R.list, LAMP, key);
    await kit.asOwner(b);

    const own = await rest('POST', R.list, { ...LAMP, name: 'Own lamp' }, key);
    const listed = await rest('GET', R.list);

    expect(own.status).toBe(201);
    expect(studyOf(own).id).not.toBe(studyOf(theirs).id);
    expect(listed.body).toEqual([own.body]);
  });

  it('refuses invalid input with the refused fields, and saves nothing', async () => {
    await kit.asOwner(businesses.b);
    const { id } = studyOf(await rest('POST', R.list, LAMP));
    const before = await rest('GET', R.list);

    const answers = [
      await rest('POST', R.list, { name: ' ', inputs: { ...INPUTS, buyPrice: -1 } }),
      await rest('POST', R.list, { ...LAMP, name: 'a\u0000b' }),
      await rest('PUT', pathOf(R.one, id), { ...LAMP, inputs: { ...INPUTS, deliveryRate: 101 } }),
      await rest('POST', pathOf(R.duplicate, id), { name: '' }),
    ];
    const after = await rest('GET', R.list);

    const refused = (fields: string[]) => ({ status: 400, body: { statusCode: 400, code: C.INVALID_INPUT, fields } });
    expect(answers).toEqual([
      refused(['name', 'inputs.buyPrice']),
      refused(['name']),
      refused(['inputs.deliveryRate']),
      refused(['name']),
    ]);
    expect(after.body).toEqual(before.body);
  });

  it("answers another business's study, an unknown id and a malformed one the same: 404, and leaves the study", async () => {
    const { a, b } = businesses;
    await kit.asOwner(b);
    const theirs = await rest('POST', R.list, LAMP);
    const theirList = await rest('GET', R.list);
    await kit.asOwner(a);

    const answers: RestAnswer[] = [];
    for (const id of [studyOf(theirs).id, '9007199254740903', 'not-an-id']) {
      answers.push(
        await rest('GET', pathOf(R.one, id)),
        await rest('PUT', pathOf(R.one, id), LAMP),
        await rest('POST', pathOf(R.duplicate, id), { name: 'Copy' }),
        await rest('DELETE', pathOf(R.one, id)),
      );
    }
    await kit.asOwner(b);
    const after = await rest('GET', R.list);

    expect(answers.map(refusalOf)).toEqual(answers.map(() => [404, C.NOT_FOUND]));
    expect(after.body).toEqual(theirList.body);
  });

  it('refuses a write that does not say JSON, so a cross-site form cannot send it (CSRF, D4981)', async () => {
    await kit.asOwner(businesses.a);
    const before = await rest('GET', R.list);

    const answer = await rest('POST', R.list, LAMP, { 'Content-Type': 'text/plain' });
    const after = await rest('GET', R.list);

    expect(refusalOf(answer)).toEqual([415, REQUEST_ERROR_CODES.JSON_REQUIRED]);
    expect(after.body).toEqual(before.body);
  });
});
