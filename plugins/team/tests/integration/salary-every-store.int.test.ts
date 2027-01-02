import { AuthPlugin } from '@cod/plugin-auth';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import {
  type BusinessFixture,
  createTwoBusinesses,
  failureOf,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authTestOptions, createTeamTestEnvironment, TeamKit } from './team-kit';
import { type MemberPageAnswer, type PaymentAnswer, PAY_TEAM_MEMBER, TEAM_MEMBERS } from './team-operations';

const SNOWFLAKE_WORKER_ID = 945;
const { server, adminClient } = createTeamTestEnvironment(SNOWFLAKE_WORKER_ID, {
  plugins: [RbacPlugin, AuthPlugin.init(authTestOptions())],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const SALARY = 47_300;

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

const employeeOf = async (business: BusinessFixture): Promise<string> => {
  const role = await kit.customRole(business, ['team.members.view']);
  const { memberId } = await kit.teamMemberWith(business, role, [business.stores[0]]);
  await kit.query('UPDATE team_member SET "baseSalary" = $2 WHERE id = $1', [memberId, SALARY]);
  return memberId;
};
const payerOn = async (business: BusinessFixture, stores: readonly StoreFixture[]): Promise<void> => {
  const role = await kit.customRole(business, ['team.members.view', 'team.salaries.pay']);
  await kit.newSession(await kit.teamMemberWith(business, role, stores), business.stores[0]);
};
const offersToPay = async (): Promise<{ readonly rest: unknown; readonly graphql: boolean }> => {
  const { body } = await kit.rest('GET', '/employees');
  const { teamMembers } = await adminClient.query<{ teamMembers: MemberPageAnswer }>(TEAM_MEMBERS, { input: {} });
  return { rest: (body as MemberPageAnswer).canPaySalaries, graphql: teamMembers.canPaySalaries };
};
const bookedFor = (memberId: string) =>
  kit.query(`SELECT id FROM outbox_event WHERE topic = 'salary.paid' AND payload->>'memberId' = $1`, [memberId]);
const paymentsOf = (memberId: string) => kit.query('SELECT id FROM salary_payment WHERE "memberId" = $1', [memberId]);
const activityOf = (memberId: string) =>
  kit.query(`SELECT id FROM activity_log WHERE "entityId" = $1 AND action LIKE 'team.%'`, [memberId]);

describe('team.salaries.pay on some stores only (D6365)', () => {
  it('is refused on both surfaces like a missing right, is not offered, and nothing is booked', async () => {
    // Arrange
    const { a } = businesses;
    const id = await employeeOf(a);
    await payerOn(a, [a.stores[0]]);

    // Act
    const rest = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'one-store' });
    const graphql = await failureOf(adminClient.query(PAY_TEAM_MEMBER, { id, idempotencyKey: 'one-store' }));
    const offered = await offersToPay();

    // Assert
    expect(rest.status).toBe(403);
    expect(graphql.codes).toEqual(['FORBIDDEN']);
    expect(offered).toEqual({ rest: false, graphql: false });
    expect(await paymentsOf(id)).toEqual([]);
    expect(await bookedFor(id)).toEqual([]);
    expect(await activityOf(id)).toEqual([]);
  });

  it('pays once the stores named are all of them', async () => {
    // Arrange
    const { a } = businesses;
    const id = await employeeOf(a);
    await payerOn(a, a.stores);

    // Act
    const rest = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'both-stores-1' });
    const afterPaymentId = (rest.body as PaymentAnswer).id;
    await adminClient.query(PAY_TEAM_MEMBER, { id, idempotencyKey: 'both-stores-2', afterPaymentId });
    const offered = await offersToPay();

    // Assert
    expect(rest.status).toBe(200);
    expect(offered).toEqual({ rest: true, graphql: true });
    expect(await paymentsOf(id)).toHaveLength(2);
  });

  it('is not asked on an archived store', async () => {
    // Arrange
    const { b } = businesses;
    const id = await employeeOf(b);
    await payerOn(b, [b.stores[0]]);
    await kit.query(`UPDATE store SET status = 'archived' WHERE id = $1`, [b.stores[1].id]);

    // Act
    const rest = await kit.rest('POST', `/employees/${id}/pay`, { idempotencyKey: 'archived-store' });
    const offered = await offersToPay();

    // Assert
    expect(rest.status).toBe(200);
    expect(offered).toEqual({ rest: true, graphql: true });
    expect(await paymentsOf(id)).toHaveLength(1);
  });
});
