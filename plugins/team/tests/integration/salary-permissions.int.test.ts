import { AuthPlugin } from '@cod/plugin-auth';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { PermissionKey } from '@cod/shared';
import {
  createTwoBusinesses,
  failureOf,
  PLUGIN_TEST_INITIAL_DATA,
  type TwoBusinesses,
  withoutGenerated,
} from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authTestOptions, createTeamTestEnvironment, freshEmail, TeamKit } from './team-kit';
import {
  INVITE_MEMBER,
  type MemberAnswer,
  type MemberDetailsAnswer,
  PAY_TEAM_MEMBER,
  type PaymentAnswer,
  TEAM_MEMBER,
  UPDATE_TEAM_MEMBER,
} from './team-operations';

const SNOWFLAKE_WORKER_ID = 1023;
const { server, adminClient } = createTeamTestEnvironment(SNOWFLAKE_WORKER_ID, {
  plugins: [RbacPlugin, AuthPlugin.init(authTestOptions())],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const SALARY = 47_300;
const NEW_SALARY = 51_900;
const FORBIDDEN_FIELD = { status: 403, body: { code: 'team.forbidden' } };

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

async function targetWithSalary(salary: number, ...keys: readonly PermissionKey[]): Promise<string> {
  const { a } = businesses;
  const { memberId } = await kit.teamMemberWith(a, await kit.customRole(a, ['team.members.view', ...keys]));
  await kit.query('UPDATE team_member SET "baseSalary" = $2 WHERE id = $1', [memberId, salary]);
  return memberId;
}

async function signedInHolding(...keys: readonly PermissionKey[]): Promise<string> {
  const { a } = businesses;
  const caller = await kit.teamMemberWith(a, await kit.customRole(a, ['team.members.view', ...keys]));
  await kit.newSession(caller, a.stores[0]);
  return caller.memberId;
}

async function storedSalary(memberId: string): Promise<number | undefined> {
  const [row] = await kit.query<{ baseSalary: number }>('SELECT "baseSalary" FROM team_member WHERE id = $1', [
    memberId,
  ]);
  return row?.baseSalary;
}

const paymentsOf = (memberId: string) => kit.query('SELECT id FROM salary_payment WHERE "memberId" = $1', [memberId]);

const activityOf = (memberId: string) =>
  kit.query(`SELECT id FROM activity_log WHERE "entityId" = $1 AND action LIKE 'team.%'`, [memberId]);

describe('team.members.edit alone', () => {
  it('sees no salary, cannot set it and cannot pay, on both surfaces, and nothing is written', async () => {
    // Arrange
    const id = await targetWithSalary(SALARY);
    await signedInHolding('team.members.edit');

    // Act
    const seen = await kit.rest('GET', `/employees/${id}`);
    const { teamMember } = await adminClient.query<{ teamMember: MemberDetailsAnswer }>(TEAM_MEMBER, { id });
    const set = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: NEW_SALARY });
    const setGraphql = await failureOf(
      adminClient.query(UPDATE_TEAM_MEMBER, { id, input: { baseSalary: NEW_SALARY } }),
    );
    const paid = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'editor' });
    const paidGraphql = await failureOf(adminClient.query(PAY_TEAM_MEMBER, { id, idempotencyKey: 'editor' }));

    // Assert
    expect(seen.status).toBe(200);
    expect(seen.body).not.toHaveProperty('baseSalary');
    expect(teamMember.baseSalary).toBeNull();
    expect(set).toMatchObject(FORBIDDEN_FIELD);
    expect(setGraphql.codes).toEqual(['team.forbidden']);
    expect(paid.status).toBe(403);
    expect(paidGraphql.codes).toEqual(['FORBIDDEN']);
    expect(await storedSalary(id)).toBe(SALARY);
    expect(await paymentsOf(id)).toEqual([]);
    expect(await activityOf(id)).toEqual([]);
  });
});

describe('team.salaries.view alone', () => {
  it('sees the salary, and neither sets nor pays it', async () => {
    // Arrange
    const id = await targetWithSalary(SALARY);
    await signedInHolding('team.salaries.view');

    // Act
    const seen = await kit.rest('GET', `/employees/${id}`);
    const set = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: NEW_SALARY });
    const paid = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'viewer' });

    // Assert
    expect(seen).toMatchObject({ status: 200, body: { baseSalary: SALARY } });
    expect([set.status, paid.status]).toEqual([403, 403]);
  });
});

describe('team.salaries.edit alone', () => {
  it('sets a salary on both surfaces without seeing it, and changes nothing else', async () => {
    // Arrange
    const id = await targetWithSalary(SALARY);
    await signedInHolding('team.salaries.edit');

    // Act
    const set = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: NEW_SALARY });
    const { updateTeamMember } = await adminClient.query<{ updateTeamMember: MemberAnswer }>(UPDATE_TEAM_MEMBER, {
      id,
      input: { baseSalary: NEW_SALARY + 1 },
    });
    const both = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: SALARY, storeAccess: 'all' });
    const commissions = await kit.rest('PATCH', `/employees/${id}`, { commissionConfigIds: [] });
    const limit = await kit.rest('POST', `/employees/${id}/limit`, { maxOpenOrders: 2 });
    const paid = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'setter' });

    // Assert
    expect(set.status).toBe(200);
    expect(set.body).not.toHaveProperty('baseSalary');
    expect(updateTeamMember.baseSalary).toBeNull();
    expect(both).toMatchObject(FORBIDDEN_FIELD);
    expect(commissions).toMatchObject(FORBIDDEN_FIELD);
    expect([limit.status, paid.status]).toEqual([403, 403]);
    expect(await storedSalary(id)).toBe(NEW_SALARY + 1);
  });

  it('refuses to set the salary of a member who holds a permission the caller lacks, and writes nothing', async () => {
    // Arrange
    const id = await targetWithSalary(SALARY, 'orders.view');
    await signedInHolding('team.salaries.edit');

    // Act
    const set = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: NEW_SALARY });

    // Assert
    expect(set).toMatchObject({ status: 403, body: { code: 'rbac.privilege-exceeded' } });
    expect(await storedSalary(id)).toBe(SALARY);
    expect(await activityOf(id)).toEqual([]);
  });

  it('refuses to set its own salary', async () => {
    // Arrange
    const own = await signedInHolding('team.salaries.edit');

    // Act
    const set = await kit.rest('PATCH', `/employees/${own}`, { baseSalary: NEW_SALARY });

    // Assert
    expect(set).toMatchObject({ status: 403, body: { code: 'team.self-action' } });
  });
});

describe('team.salaries.pay alone', () => {
  it('pays without learning the amount, on both surfaces, and sets nothing', async () => {
    // Arrange
    const id = await targetWithSalary(SALARY);
    await signedInHolding('team.salaries.pay');

    // Act
    const paid = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'payer-1' });
    const { payTeamMember } = await adminClient.query<{ payTeamMember: PaymentAnswer }>(PAY_TEAM_MEMBER, {
      id,
      idempotencyKey: 'payer-2',
    });
    const set = await kit.rest('PATCH', `/employees/${id}`, { baseSalary: NEW_SALARY });

    // Assert
    expect(paid.status).toBe(200);
    expect(paid.body).not.toHaveProperty('amount');
    expect(payTeamMember.amount).toBeNull();
    expect(withoutGenerated(JSON.stringify([paid.body, payTeamMember]))).not.toContain(String(SALARY));
    expect(set.status).toBe(403);
    expect(await paymentsOf(id)).toHaveLength(2);
  });

  it('refuses a salary of 0 with 422 and its own pay with 403', async () => {
    // Arrange
    const id = await targetWithSalary(0);
    const own = await signedInHolding('team.salaries.pay');

    // Act
    const unset = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'unset' });
    const self = await kit.rest('POST', `/employees/${own}/pay`, { idempotencyKey: 'self' });

    // Assert
    expect(unset).toMatchObject({ status: 422, body: { code: 'team.salary-not-set' } });
    expect(self).toMatchObject({ status: 403, body: { code: 'team.self-action' } });
    expect(await paymentsOf(id)).toEqual([]);
  });
});

describe('a salary in an invitation', () => {
  const inviteOf = async (email: string, pay: { readonly baseSalary?: number }) => ({
    email,
    roleIds: [await kit.customRole(businesses.a, ['team.members.view'])],
    storeAccess: 'all' as const,
    ...pay,
  });
  const storedByEmail = (email: string) =>
    kit.query<{ baseSalary: number }>('SELECT "baseSalary" FROM team_member WHERE "emailKey" = $1', [email]);

  it('is refused to an inviter without team.salaries.edit, on both surfaces, and stores nobody', async () => {
    // Arrange
    const email = freshEmail('with-salary');
    const input = await inviteOf(email, { baseSalary: SALARY });
    await signedInHolding('team.members.invite', 'team.members.edit');

    // Act
    const rest = await kit.rest('POST', '/employees', input);
    const graphql = await failureOf(adminClient.query(INVITE_MEMBER, { input }));

    // Assert
    expect(rest).toMatchObject(FORBIDDEN_FIELD);
    expect(graphql.codes).toEqual(['team.forbidden']);
    expect(await storedByEmail(email)).toEqual([]);
  });

  it('may be left out by any inviter and is then stored as 0', async () => {
    // Arrange
    const email = freshEmail('no-salary');
    const input = await inviteOf(email, {});
    await signedInHolding('team.members.invite');

    // Act
    const rest = await kit.rest('POST', '/employees', input);

    // Assert
    expect(rest.status).toBe(201);
    expect(rest.body).not.toHaveProperty('baseSalary');
    expect(await storedByEmail(email)).toEqual([{ baseSalary: 0 }]);
  });
});
