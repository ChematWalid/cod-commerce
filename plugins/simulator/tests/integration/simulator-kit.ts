import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { IDEMPOTENCY_KEY_HEADER, type PermissionKey, SIMULATION_ROUTES, vendurePermissionName } from '@cod/shared';
import {
  type BusinessFixture,
  createMember,
  type CredentialsFixture,
  PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN,
  type StoreFixture,
} from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import gql from 'graphql-tag';
import { financeTestEnvironment } from '../../../finance/tests/integration/finance-kit';
import { SimulatorPlugin } from '../../simulator.plugin';

const CREATE_BUSINESS_ROLE = gql`
  mutation ($input: CreateBusinessRoleInput!) {
    createBusinessRole(input: $input) {
      id
    }
  }
`;

const SET_MEMBER_ACCESS = gql`
  mutation ($input: SetMemberAccessInput!) {
    setMemberAccess(input: $input) {
      administratorId
    }
  }
`;

export const R = SIMULATION_ROUTES;
export const pathOf = (route: string, id: string): string => route.replace(':id', id);

export const simulatorTestEnvironment = (snowflakeWorkerId: number): ReturnType<typeof financeTestEnvironment> =>
  financeTestEnvironment(snowflakeWorkerId, [SimulatorPlugin]);

export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

export const refusalOf = ({ status, body }: RestAnswer): [number, unknown] => [
  status,
  (body as { code?: unknown }).code,
];

export function simulatorKit({ server, adminClient: client }: ReturnType<typeof simulatorTestEnvironment>) {
  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    server.app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

  const administratorIdOf = async ({ email }: CredentialsFixture): Promise<number> => {
    const [row] = await sql<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [email]);
    if (row === undefined) throw new Error('the member has no administrator');
    return row.id;
  };

  const signIn = async ({ email, password }: CredentialsFixture, store: StoreFixture): Promise<void> => {
    client.setChannelToken(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await client.asUserWithCredentials(email, password);
    client.setChannelToken(store.channelToken);
  };

  const asOwner = (business: BusinessFixture): Promise<void> => signIn(business.owner, business.stores[0]);

  const asMember = async (
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores: readonly StoreFixture[] = business.stores,
  ): Promise<CredentialsFixture> => {
    const code = `sim-${randomBytes(4).toString('hex')}`;
    const [store] = business.stores;
    const member = await createMember(server.app, client, { code, business, store, permissions: [] });
    await asOwner(business);
    const { createBusinessRole } = await client.query<{ createBusinessRole: { id: string } }>(CREATE_BUSINESS_ROLE, {
      input: { name: code, grants },
    });
    const storeIds = stores.map(({ id }) => id);
    await client.query(SET_MEMBER_ACCESS, {
      input: {
        administratorId: String(await administratorIdOf(member)),
        roleIds: [createBusinessRole.id],
        storeAccess: 'selected',
        storeIds,
      },
    });
    await signIn(member, store);
    return member;
  };

  const grantOnStore = async (member: CredentialsFixture, store: StoreFixture, key: PermissionKey): Promise<void> => {
    await sql(
      `WITH added AS (INSERT INTO role (code, description, permissions) VALUES ($1, $1, $2) RETURNING id),
         reach AS (INSERT INTO role_channels_channel ("roleId", "channelId")
           SELECT added.id, store."channelId" FROM added, store WHERE store.id = $3)
       INSERT INTO user_roles_role ("userId", "roleId")
         SELECT administrator."userId", added.id FROM added, administrator WHERE administrator."emailAddress" = $4`,
      [`one-store-${randomBytes(4).toString('hex')}`, vendurePermissionName(key), store.id, member.email],
    );
    await signIn(member, store);
  };

  const asAnonymous = async (business: BusinessFixture): Promise<void> => {
    await client.asAnonymousUser();
    client.setChannelToken(business.stores[0].channelToken);
  };

  const rest = async (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<RestAnswer> => {
    const { port } = (server.app.getHttpServer() as Server).address() as AddressInfo;
    const keyed = method === 'POST' ? { [IDEMPOTENCY_KEY_HEADER]: randomUUID(), ...headers } : headers;
    const init = { method, headers: keyed, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
    const response = await client.fetch(`http://localhost:${String(port)}${path}`, init);
    const text = await response.text();
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
  };

  return { asOwner, asMember, grantOnStore, asAnonymous, administratorIdOf, rest, sql };
}
