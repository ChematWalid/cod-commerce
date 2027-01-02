import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import type { SimpleGraphQLClient } from '@vendure/testing';
import { TeamKit } from '../../../team/tests/integration/team-kit';
import { distributionKit, type TestMember } from './distribution-kit';

/** A REST answer. */
export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

/** A REST answer's body as a record. */
export const fieldsOf = (answer: RestAnswer): Record<string, unknown> => answer.body as Record<string, unknown>;

/** A REST answer's body as a list of records. */
export const rowsOf = (answer: RestAnswer): Record<string, unknown>[] => answer.body as Record<string, unknown>[];

/** The calls the API tests add to the distribution kit. */
interface ApiCalls {
  asOwner(business: BusinessFixture, store?: StoreFixture): Promise<void>;
  asMember(
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ): Promise<TestMember>;
  ownerId(business: BusinessFixture): Promise<string>;
  rest(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<RestAnswer>;
  activityCount(business: BusinessFixture, action: string): Promise<number>;
}

/** The distribution kit plus sign-ins and REST calls with the client's session, for the API tests. */
export type DistributionApiKit = ReturnType<typeof distributionKit> & ApiCalls;

/** Builds the {@link DistributionApiKit}. */
export function distributionApiKit(
  app: INestApplication,
  client: SimpleGraphQLClient,
  firstOrderId: number,
): DistributionApiKit {
  const base = distributionKit(app, client, firstOrderId);
  const team = new TeamKit(app, client);

  /** Signs in as the business owner on `store` (its first by default). */
  const asOwner = (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<void> =>
    team.signIn(business.owner, store);

  /** Signs in as a new member whose one role holds `grants` on `stores` (every store when omitted), on its first. */
  const asMember = async (
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ): Promise<TestMember> => {
    const created = await team.teamMemberWith(business, await team.customRole(business, grants), stores);
    await team.signIn(created, stores?.[0] ?? business.stores[0]);
    return { administratorId: String(created.administratorId), memberId: created.memberId };
  };

  /** The owner's administrator id. */
  const ownerId = async (business: BusinessFixture): Promise<string> =>
    String(await team.administratorIdOf(business.owner.email));

  /** A REST call with the client's session and channel; a body goes as JSON. */
  const rest = async (
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<RestAnswer> => {
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    const init = { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
    const response = await client.fetch(`http://localhost:${String(port)}${path}`, init);
    const text = await response.text();
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
  };

  /** The business's activity rows of `action`. */
  const activityCount = async (business: BusinessFixture, action: string): Promise<number> => {
    const [row] = await base.sql<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM activity_log WHERE "businessId" = $1 AND action = $2',
      [business.businessId, action],
    );
    return row?.count ?? 0;
  };

  return { ...base, asOwner, asMember, ownerId, rest, activityCount };
}
