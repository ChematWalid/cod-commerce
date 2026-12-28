import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import {
  IDEMPOTENCY_KEY_HEADER,
  type PartitionedTableSchema,
  type PermissionKey,
  SIMULATION_ROUTES,
} from '@cod/shared';
import {
  type BusinessFixture,
  createMember,
  createPluginTestEnvironment,
  type CredentialsFixture,
  loadPluginTestDbConfig,
  PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN,
  type PluginTestEnvironmentOptions,
  type StoreFixture,
  withPartitionedSchemas,
} from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import gql from 'graphql-tag';
import { SimulatorPlugin } from '../../simulator.plugin';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';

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

export function simulatorTestEnvironment(
  snowflakeWorkerId: number,
  rbac: {
    readonly plugin: PluginTestEnvironmentOptions['plugins'][number];
    readonly activityLog: PartitionedTableSchema;
  },
): ReturnType<typeof createPluginTestEnvironment> {
  const environment = createPluginTestEnvironment({
    plugins: [
      RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
      TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId }),
      PlatformPartitionsPlugin,
      rbac.plugin,
      SimulatorPlugin,
    ],
    db: loadPluginTestDbConfig(process.env),
  });
  withPartitionedSchemas(environment.server, [rbac.activityLog], PartitionMaintenanceService);
  return environment;
}

export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

export const refusalOf = ({ status, body }: RestAnswer): [number, unknown] => [
  status,
  (body as { code?: unknown }).code,
];

export function simulatorKit({ server, adminClient: client }: ReturnType<typeof createPluginTestEnvironment>) {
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
  ): Promise<void> => {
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

  return { asOwner, asMember, asAnonymous, administratorIdOf, rest, sql };
}
