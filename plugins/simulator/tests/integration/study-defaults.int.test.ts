import { randomUUID } from 'node:crypto';
import { FINANCE_DEFAULTS, FINANCE_ROUTES, type StudyView } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BOOT_TIMEOUT_MS } from '../../../finance/tests/integration/finance-kit';
import { INPUTS } from '../fakes/studies-world';
import { pathOf, R, simulatorKit, simulatorTestEnvironment } from './simulator-kit';

const environment = simulatorTestEnvironment(970);
const kit = simulatorKit(environment);
const { rest } = kit;
const [STUDIES, CARRIER_CASH] = ['finance.study.view', 'finance.carrier-cash.view'] as const;
const OF_BUSINESS = 350;
const OF_PRODUCT = FINANCE_DEFAULTS.returnFee;
let businesses: TwoBusinesses;

const setReturnFee = async (returnFee: number): Promise<void> => {
  const saved = await rest('PUT', FINANCE_ROUTES.settings, { returnFee, idempotencyKey: randomUUID() });
  expect(saved.status).toBe(200);
};
const prefilled = async (): Promise<unknown> => {
  const { status, body } = await rest('GET', R.defaults);
  expect(status).toBe(200);
  return (body as { returnFee?: unknown }).returnFee;
};

beforeAll(async () => {
  await environment.server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  businesses = await createTwoBusinesses(environment.adminClient);
  await kit.asOwner(businesses.a);
  await setReturnFee(OF_BUSINESS);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await environment.server.destroy();
});

describe('the return fee a new study starts with', () => {
  it("is the business's own for a reader who sees carrier cash on every store", async () => {
    await kit.asMember(businesses.a, [STUDIES, CARRIER_CASH]);

    expect(await prefilled()).toBe(OF_BUSINESS);
  });

  it('is the product default for a reader who does not see carrier cash', async () => {
    await kit.asMember(businesses.a, [STUDIES]);

    expect(await prefilled()).toBe(OF_PRODUCT);
  });

  it('is the product default for a reader who sees carrier cash on one store of two', async () => {
    const member = await kit.asMember(businesses.a, [STUDIES]);
    const [first, ...others] = businesses.a.stores;
    await kit.grantOnStore(member, first, CARRIER_CASH);
    const onOneStore = await prefilled();
    for (const store of others) await kit.grantOnStore(member, store, CARRIER_CASH);

    expect([onOneStore, await prefilled()]).toEqual([OF_PRODUCT, OF_BUSINESS]);
  });

  it("is never another business's", async () => {
    await kit.asOwner(businesses.b);

    expect(await prefilled()).toBe(OF_PRODUCT);
  });

  it('stays what its author kept in a saved study when the setting changes', async () => {
    const { a } = await createTwoBusinesses(environment.adminClient);
    await kit.asOwner(a);
    const saved = (await rest('POST', R.list, { name: 'Lamp', inputs: INPUTS })).body as StudyView;

    await setReturnFee(OF_BUSINESS);

    expect((await rest('GET', pathOf(R.one, saved.id))).body).toEqual(saved);
  });
});
