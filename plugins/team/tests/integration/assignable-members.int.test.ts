import { AuthPlugin } from '@cod/plugin-auth';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AssignableMembersReader } from '../../infrastructure/assignable-members.reader';
import { authTestOptions, createTeamTestEnvironment, TeamKit } from './team-kit';

const SNOWFLAKE_WORKER_ID = 956;
const { server, adminClient } = createTeamTestEnvironment(SNOWFLAKE_WORKER_ID, {
  plugins: [RbacPlugin, AuthPlugin.init(authTestOptions())],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});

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

/** The members distribution may hand orders in `business`, read with no actor (D4408). */
async function listOf(business: BusinessFixture) {
  const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
  return server.app.get(AssignableMembersReader).list(new RequestTenantScope(ctx, toBusinessId(business.businessId)));
}

describe('assignable members (D4408, R3)', () => {
  it("lists only the business's members, by administrator id, with where they may see orders", async () => {
    // Arrange
    const { a, b } = businesses;
    const viewer = await kit.customRole(a, ['orders.view']);
    const anywhere = await kit.teamMemberWith(a, viewer);
    const secondStore = await kit.teamMemberWith(a, viewer, [a.stores[1]]);
    const foreign = await kit.teamMemberWith(b, await kit.customRole(b, ['orders.view']));

    // Act
    const members = await listOf(a);

    // Assert
    expect(members.find((member) => member.memberId === anywhere.memberId)).toMatchObject({
      administratorId: String(anywhere.administratorId),
      status: 'active',
      removedAt: null,
      receivingOrders: true,
      maxOpenOrders: null,
      ordersView: { storeAccess: 'all', storeIds: [] },
    });
    expect(members.find((member) => member.memberId === secondStore.memberId)?.ordersView).toEqual({
      storeAccess: 'selected',
      storeIds: [a.stores[1].id],
    });
    expect(members.map((member) => member.memberId)).not.toContain(foreign.memberId);
    const ids = members.map((member) => Number(member.administratorId));
    expect(ids).toEqual([...ids].sort((left, right) => left - right));
  });

  it('gives a member whose only role lacks orders.view no order access', async () => {
    // Arrange
    const { a } = businesses;
    const member = await kit.teamMemberWith(a, await kit.customRole(a, ['team.members.view']));

    // Act
    const members = await listOf(a);

    // Assert
    expect(members.find((entry) => entry.memberId === member.memberId)?.ordersView).toBeNull();
  });

  it('keeps a removed member with its removal time, and leaves out an invitee with no account', async () => {
    // Arrange
    const { a } = businesses;
    const removed = await kit.teamMemberWith(a, await kit.customRole(a, ['orders.view']));
    await kit.query(`UPDATE team_member SET status = 'removed', "removedAt" = now() WHERE id = $1`, [removed.memberId]);
    const [invitee] = await kit.query<{ id: string }>(
      `INSERT INTO team_member ("id", "businessId", "administratorId", "email", "emailKey", "status",
         "commissionConfigIds", "baseSalary", "receivingOrders", "createdAt", "updatedAt")
       VALUES ('956000001', $1, NULL, 'invitee@example.test', 'invitee@example.test', 'invited', '{}', 0, true,
         now(), now()) RETURNING id`,
      [a.businessId],
    );

    // Act
    const members = await listOf(a);

    // Assert
    expect(members.find((entry) => entry.memberId === removed.memberId)?.removedAt).toBeInstanceOf(Date);
    expect(members.map((entry) => entry.memberId)).not.toContain(invitee?.id);
  });
});
