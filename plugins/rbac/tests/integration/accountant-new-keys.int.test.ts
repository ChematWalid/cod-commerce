import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BusinessRoleEntity } from '../../infrastructure/business-role.entity';
import { createConvergeKit } from './converge-kit';
import { createRbacTestEnvironment } from './rbac-test-environment';

const SNOWFLAKE_WORKER_ID = 1015;
describe('an accountant role stored before accountants held a key they hold now', () => {
  const { server, adminClient } = createRbacTestEnvironment(SNOWFLAKE_WORKER_ID);
  const { repository, context, converge } = createConvergeKit(server, adminClient);
  let businesses: TwoBusinesses;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    businesses = await createTwoBusinesses(adminClient);
  });

  afterAll(async () => {
    await server.destroy();
  });

  it.each([
    ['inventory.buy-prices', 'Books'],
    ['finance.collections.record', 'Till'],
  ] as const)('gets %s on the next deploy, and a custom role made from it does not change', async (key, name) => {
    const roles = repository(BusinessRoleEntity);
    const { businessId } = businesses.a;
    const { id, permissions, description, createdAt, updatedAt } = await roles.findOneByOrFail({
      businessId,
      builtInKey: 'accountant',
    });
    const before = permissions.filter((held) => held !== key);
    const copyId = server.app.get<SnowflakeIdGeneratorPort>(SNOWFLAKE_ID_GENERATOR).next();
    const copy = { id: copyId, businessId, name, nameKey: name.toLowerCase(), description: null, builtInKey: null };
    await roles.update({ id }, { permissions: before, description: 'What the role did before' });
    await roles.insert({ ...copy, permissions: before, createdAt, updatedAt });

    await converge().convergeAll(await context());

    expect(permissions).toContain(key);
    expect(await roles.findOneByOrFail({ id })).toMatchObject({ permissions, description });
    expect((await roles.findOneByOrFail({ id: copyId })).permissions).toEqual(before);
  });
});
