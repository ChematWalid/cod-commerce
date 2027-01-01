import { vendurePermissionName } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { type Permission, Role, RoleService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BusinessRoleEntity } from '../../infrastructure/business-role.entity';
import { RoleBindingEntity } from '../../infrastructure/role-binding.entity';
import { createConvergeKit } from './converge-kit';
import { createRbacTestEnvironment } from './rbac-test-environment';
import { allStoresRole, EFFECTIVE_PERMISSIONS, RoleApi, RoleTeam } from './roles-kit';

const SNOWFLAKE_WORKER_ID = 1015;
const REMOVED_PERMISSION = 'CodFinanceRecordsView' as unknown as Permission;
const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'] as const;

describe('a custom role whose stored keys a migration split', () => {
  const { server, adminClient } = createRbacTestEnvironment(SNOWFLAKE_WORKER_ID);
  const { repository, vendureRole, context, converge, sessionTokens, spyOnCacheDelete, deletedTokens } =
    createConvergeKit(server, adminClient);
  const api = new RoleApi(adminClient);
  let businesses: TwoBusinesses;
  let team: RoleTeam;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    businesses = await createTwoBusinesses(adminClient);
    team = new RoleTeam(server.app, adminClient, businesses, 'split');
  });

  afterAll(async () => {
    await server.destroy();
  });

  it('gives its holder the new keys in the engine and in the session already open', async () => {
    // Arrange
    await team.asOwner();
    const role = await api.create({ ...allStoresRole('Payroll', {}), grants: ['team.members.edit'] });
    const member = await team.signedInMember([role.id], undefined);
    const tokens = await sessionTokens(member.credentials);
    await repository(BusinessRoleEntity).update(
      { id: role.id },
      { permissions: ['team.members.edit', ...SALARY_KEYS] },
    );
    const deleted = spyOnCacheDelete();

    // Act
    await converge().convergeAll(await context());

    // Assert
    const [binding] = await repository(RoleBindingEntity).findBy({ businessRoleId: role.id });
    const { permissions } = await vendureRole(binding?.vendureRoleId ?? 0);
    expect(permissions).toEqual(expect.arrayContaining(SALARY_KEYS.map(vendurePermissionName)));
    expect(deletedTokens(deleted)).toEqual(expect.arrayContaining(tokens));
    adminClient.setAuthToken(member.token);
    const { effectivePermissions } = await adminClient.query<{ effectivePermissions: { permissions: string[] } }>(
      EFFECTIVE_PERMISSIONS,
    );
    expect(effectivePermissions.permissions).toEqual(expect.arrayContaining([...SALARY_KEYS]));
  });

  it("loses a key the catalogue no longer has once the server starts and converges, and leaves another business's role as it was", async () => {
    // Arrange
    const engineRoleOf = async (owners: RoleTeam, name: string): Promise<Role> => {
      await owners.asOwner();
      const role = await api.create({ ...allStoresRole(name, {}), grants: ['finance.expenses.view'] });
      await owners.assign((await owners.member()).id, [role.id]);
      const [binding] = await repository(RoleBindingEntity).findBy({ businessRoleId: role.id });
      return vendureRole(binding?.vendureRoleId ?? 0);
    };
    const teamOfB = new RoleTeam(server.app, adminClient, { a: businesses.b, b: businesses.a }, 'split-b');
    const ofA = await engineRoleOf(team, 'Bookkeeper');
    const ofB = await engineRoleOf(teamOfB, 'Bookkeeper');
    await repository(Role).update(ofA.id, {
      permissions: [...ofA.permissions, REMOVED_PERMISSION],
    });
    expect((await vendureRole(Number(ofA.id))).permissions).toContain(REMOVED_PERMISSION);

    // Act
    await server.app.get(RoleService).initRoles();
    await converge().convergeAll(await context());

    // Assert
    const after = await vendureRole(Number(ofA.id));
    expect(after.permissions).not.toContain(REMOVED_PERMISSION);
    expect([...after.permissions].sort()).toEqual([...ofA.permissions].sort());
    expect(await vendureRole(Number(ofB.id))).toEqual(ofB);
  });
});
