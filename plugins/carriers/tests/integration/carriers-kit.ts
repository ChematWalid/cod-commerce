import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AuthPlugin } from '@cod/plugin-auth';
import { ORDER_EVENT_SCHEMA } from '@cod/plugin-order-ops';
import { parseKekRing, PlatformSecretsPlugin } from '@cod/plugin-platform-secrets';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TeamPlugin } from '@cod/plugin-team';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import {
  type CarrierAccountDetails,
  CARRIER_ROUTES,
  type PartitionedTableSchema,
  type PermissionKey,
  toBusinessId,
} from '@cod/shared';
import type { BusinessFixture, createPluginTestEnvironment, StoreFixture } from '@cod/testing';
import { Inject, type INestApplication } from '@nestjs/common';
import {
  PluginCommonModule,
  RequestContextService,
  TransactionalConnection,
  type VendureConfig,
  VendurePlugin,
} from '@vendure/core';
import type { SimpleGraphQLClient } from '@vendure/testing';
import { expect, vi } from 'vitest';
import { orderIntakeTestEnvironment } from '../../../order-intake/tests/integration/order-intake-test-plugins';
import { ORDER_OPS_TEST_PLUGINS } from '../../../order-ops/tests/integration/order-ops-kit';
import { signInFromFreshAddresses, TEST_CLIENT_IP_HEADER } from '../../../team/tests/integration/fresh-sign-in-address';
import { authTestOptions, TEST_DASHBOARD_URL, TeamKit } from '../../../team/tests/integration/team-kit';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar, CarriersPlugin } from '../../index';
import { FakeCarrier } from '../fixtures/fake-carrier';

export const BOOT_TIMEOUT_MS = 240_000;
export const TEST_TIMEOUT_MS = 120_000;
/** The placeholder ring of `apps/server/.env.example`: it protects nothing. */
export const TEST_KEKS = `k1:${'00'.repeat(32)}`;

/** The adapter every carriers integration test connects to. */
export const fakeCarrier = new FakeCarrier();

/** Registers {@link fakeCarrier} the way a carrier plugin does, in `onModuleInit`. */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin] })
class FakeCarrierPlugin {
  constructor(@Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar) {}

  onModuleInit(): void {
    this.registrar.register(fakeCarrier);
  }
}

/** What a plugin that reads carrier accounts (finance, P6.S3) adds to the same server. */
interface PluginsAfterCarriers {
  readonly after: NonNullable<VendureConfig['plugins']>;
  readonly partitionedSchemas: readonly PartitionedTableSchema[];
}

/** The server's whole chain for carriers: the tenant secrets, intake, order-ops, team and the plugin. */
export function carriersTestEnvironment(
  snowflakeWorkerId: number,
  more: PluginsAfterCarriers = { after: [], partitionedSchemas: [] },
): ReturnType<typeof createPluginTestEnvironment> {
  const environment = orderIntakeTestEnvironment(snowflakeWorkerId, `test-carriers-${String(snowflakeWorkerId)}`, {
    plugins: [
      RbacPlugin,
      AuthPlugin.init(authTestOptions()),
      PlatformSecretsPlugin.init({ kekRing: parseKekRing(TEST_KEKS, 'k1') }),
    ],
    after: [
      ...ORDER_OPS_TEST_PLUGINS,
      TeamPlugin.init({ dashboardUrl: TEST_DASHBOARD_URL }),
      CarriersPlugin,
      FakeCarrierPlugin,
      ...more.after,
    ],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA, ORDER_EVENT_SCHEMA, ...more.partitionedSchemas],
    clientIpHeader: TEST_CLIENT_IP_HEADER,
  });
  signInFromFreshAddresses(environment.adminClient);
  return environment;
}

/** A REST answer. */
export interface RestAnswer {
  readonly status: number;
  readonly text: string;
  readonly body: Record<string, unknown>;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Sign-ins, REST calls and direct reads for the carriers integration tests. */
export function carriersKit(app: INestApplication, client: SimpleGraphQLClient) {
  const team = new TeamKit(app, client);

  const asOwner = (business: BusinessFixture): Promise<void> => team.signIn(business.owner, business.stores[0]);

  /** A new member of `business` whose one role holds `grants` on `stores` (every store when omitted). */
  const member = async (
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ) => team.teamMemberWith(business, await team.customRole(business, grants), stores);

  /** Signs in as a new {@link member}. */
  const asMember = async (
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ): Promise<void> => {
    await team.signIn(await member(business, grants, stores), stores?.[0] ?? business.stores[0]);
  };

  /** A call with the client's session and channel; `body` goes as it is when it is text, else as JSON. */
  const rest = async (
    method: Method,
    path: string,
    body?: unknown,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<RestAnswer> => {
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    const sent = body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) };
    const response = await client.fetch(`http://localhost:${String(port)}${path}`, { method, headers, ...sent });
    const text = await response.text();
    return { status: response.status, text, body: (text === '' ? {} : JSON.parse(text)) as Record<string, unknown> };
  };

  /** Connects an account as the signed-in caller and answers it; anything but 201 fails the test. */
  const connect = async (body: unknown): Promise<CarrierAccountDetails> => {
    const answer = await rest('POST', CARRIER_ROUTES.accounts, body);
    if (answer.status !== 201) throw new Error(`connect answered ${String(answer.status)}: ${answer.text}`);
    return answer.body as unknown as CarrierAccountDetails;
  };

  const scopeOf = async (business: BusinessFixture): Promise<RequestTenantScope> =>
    new RequestTenantScope(
      await app.get(RequestContextService).create({ apiType: 'admin' }),
      toBusinessId(business.businessId),
    );

  /** Test-only direct SQL. */
  const sql = <T = Record<string, unknown>>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

  return { team, asOwner, member, asMember, rest, connect, scopeOf, sql };
}

/** The path of a route that names one id. */
export const pathOf = (route: string, id: string): string => route.replace(/:\w+/, id);

/** Resolves once one session of the test database waits for a row lock. */
export const untilOneWaits = ({ sql }: Pick<ReturnType<typeof carriersKit>, 'sql'>): Promise<void> =>
  vi.waitFor(
    async () => {
      const waiting = await sql(
        `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      expect(waiting).toHaveLength(1);
    },
    { timeout: 10_000 },
  );
