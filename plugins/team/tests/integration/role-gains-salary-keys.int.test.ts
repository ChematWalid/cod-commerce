import { AuthPlugin } from '@cod/plugin-auth';
import { ACTIVITY_LOG_SCHEMA, asOperationContext, RbacConvergeService, RbacPlugin } from '@cod/plugin-rbac';
import type { PermissionKey } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { invitationTokenFor } from './mailpit';
import { authTestOptions, createTeamTestEnvironment, freshEmail, MEMBER_PASSWORD, TeamKit } from './team-kit';

const SNOWFLAKE_WORKER_ID = 1007;
const { server, adminClient } = createTeamTestEnvironment(SNOWFLAKE_WORKER_ID, {
  plugins: [RbacPlugin, AuthPlugin.init(authTestOptions())],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const KEYS_BEFORE: readonly PermissionKey[] = ['team.members.view', 'team.members.edit'];
const KEYS_AFTER: readonly PermissionKey[] = [
  ...KEYS_BEFORE,
  'team.salaries.view',
  'team.salaries.edit',
  'team.salaries.pay',
];

let businesses: TwoBusinesses;
let kit: TeamKit;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  businesses = await createTwoBusinesses(adminClient);
  kit = new TeamKit(server.app, adminClient);
});

afterAll(async () => {
  await server.destroy();
});

const ownerOfA = () => kit.newSession(businesses.a.owner, businesses.a.stores[0]);

async function managerOfA() {
  const { a } = businesses;
  return kit.teamMemberWith(a, await kit.builtInRoleId(a, 'manager'));
}

async function leaveRoleAsMigrated(roleId: string): Promise<void> {
  await kit.query('UPDATE business_role SET permissions = $2 WHERE id = $1', [roleId, KEYS_AFTER]);
  const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
  await server.app.get(RbacConvergeService).convergeAll(asOperationContext(ctx));
}

async function inviteWith(roleId: string, label: string): Promise<{ email: string; token: string }> {
  const email = freshEmail(label);
  const invited = await kit.rest('POST', '/employees', { email, roleIds: [roleId], storeAccess: 'all' });
  expect(invited.status).toBe(201);
  return { email, token: await invitationTokenFor(email) };
}

const accept = (token: string) =>
  kit.publicRest({
    method: 'POST',
    path: '/team/invitations/accept',
    body: { token, firstName: 'Salima', lastName: 'Haddad', password: MEMBER_PASSWORD },
  });

const invitationOf = async (email: string) => {
  const [row] = await kit.query<{ acceptedAt: Date | null; revokedAt: Date | null; removedAt: Date | null }>(
    `SELECT i."acceptedAt", i."revokedAt", m."removedAt" FROM invitation i JOIN team_member m ON m.id = i."memberId"
      WHERE m."emailKey" = $1`,
    [email],
  );
  return row;
};

const statusOf = async (memberId: string) => {
  const [row] = await kit.query<{ status: string }>('SELECT status FROM team_member WHERE id = $1', [memberId]);
  return row?.status;
};

describe('a pending invitation to a role that has gained team.salaries.pay since', () => {
  it("is refused and revoked when a Manager sent it, and accepted with the role's new keys when the Owner did", async () => {
    // Arrange
    const { a } = businesses;
    const role = await kit.customRole(a, KEYS_BEFORE);
    const manager = await managerOfA();
    await kit.newSession(manager, a.stores[0]);
    const fromManager = await inviteWith(role, 'from-manager');
    await ownerOfA();
    const fromOwner = await inviteWith(role, 'from-owner');
    await leaveRoleAsMigrated(role);

    // Act
    const refused = await accept(fromManager.token);
    const accepted = await accept(fromOwner.token);

    // Assert
    expect(refused).toMatchObject({ status: 400, body: { code: 'team.invitation-invalid' } });
    expect(await invitationOf(fromManager.email)).toEqual({
      acceptedAt: null,
      revokedAt: expect.any(Date) as Date,
      removedAt: expect.any(Date) as Date,
    });
    expect(await kit.query('SELECT id FROM administrator WHERE "emailAddress" = $1', [fromManager.email])).toEqual([]);
    expect(accepted.status).toBe(200);
    await kit.newSession({ email: fromOwner.email, password: MEMBER_PASSWORD }, a.stores[0]);
    const seen = await kit.rest('GET', `/employees/${manager.memberId}`);
    expect(seen).toMatchObject({ status: 200, body: { baseSalary: 0 } });
  });
});

describe('a deactivated member whose role has gained team.salaries.pay since', () => {
  it('stays inactive when a Manager reactivates it, and gets its access back from the Owner', async () => {
    // Arrange
    const { a } = businesses;
    const role = await kit.customRole(a, KEYS_BEFORE);
    const member = await kit.teamMemberWith(a, role);
    const manager = await managerOfA();
    await ownerOfA();
    expect((await kit.rest('POST', `/employees/${member.memberId}/deactivate`)).status).toBe(200);
    await leaveRoleAsMigrated(role);

    // Act
    await kit.newSession(manager, a.stores[0]);
    const byManager = await kit.rest('POST', `/employees/${member.memberId}/reactivate`);
    const statusAfterManager = await statusOf(member.memberId);
    await ownerOfA();
    const byOwner = await kit.rest('POST', `/employees/${member.memberId}/reactivate`);

    // Assert
    expect(byManager).toMatchObject({ status: 409, body: { code: 'team.access-unavailable' } });
    expect(statusAfterManager).toBe('inactive');
    expect(byOwner).toMatchObject({ status: 200, body: { status: 'active' } });
    await kit.newSession(member, a.stores[0]);
    const seen = await kit.rest('GET', `/employees/${manager.memberId}`);
    expect(seen).toMatchObject({ status: 200, body: { baseSalary: 0 } });
  });
});
