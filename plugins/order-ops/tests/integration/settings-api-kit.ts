import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PartitionedTableSchema, PermissionKey } from '@cod/shared';
import {
  type BusinessFixture,
  createMember,
  createPluginTestEnvironment,
  PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN,
  type StoreFixture,
} from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import type { VendureConfig } from '@vendure/core';
import type { SimpleGraphQLClient } from '@vendure/testing';
import gql from 'graphql-tag';
import { CodOrdersKit } from '../../../order-intake/tests/integration/cod-orders-kit';
import { sqlOf } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderIntakeTestEnvironment } from '../../../order-intake/tests/integration/order-intake-test-plugins';
import { ORDER_EVENT_SCHEMA } from '../../infrastructure/order-event-schema';
import { ORDER_OPS_TEST_PLUGINS } from './order-ops-kit';

const CREATE_ROLE = `mutation ($input: CreateBusinessRoleInput!) { createBusinessRole(input: $input) { id } }`;
const SET_ACCESS = `mutation ($input: SetMemberAccessInput!) { setMemberAccess(input: $input) { administratorId } }`;

/** A REST answer. */
export interface RestAnswer {
  readonly status: number;
  readonly body: unknown;
}

/** A REST answer's body as a record, for field reads. */
export const fieldsOf = (answer: RestAnswer): Record<string, unknown> => answer.body as Record<string, unknown>;

/** A REST answer's body as a list of records. */
export const rowsOf = (answer: RestAnswer): Record<string, unknown>[] => answer.body as Record<string, unknown>[];

/** Rbac's plugin and activity log schema: a test file passes them, since only test files may import rbac's entry. */
export interface RbacModules {
  readonly plugins: NonNullable<VendureConfig['plugins']>;
  readonly partitionedSchemas: readonly PartitionedTableSchema[];
  /** Plugins that import order-ops, registered after it, and the client address header their sign-ins need. */
  readonly after?: NonNullable<VendureConfig['plugins']>;
  readonly clientIpHeader?: string;
}

/**
 * A Vendure test server with order-ops after intake and rbac with its activity log, so the settings handlers' guard
 * and activity rows run as on the server. One snowflake worker id per file.
 */
export function settingsApiEnvironment(
  snowflakeWorkerId: number,
  rbac: RbacModules,
): ReturnType<typeof createPluginTestEnvironment> {
  return orderIntakeTestEnvironment(snowflakeWorkerId, `test-order-ops-${String(snowflakeWorkerId)}`, {
    plugins: rbac.plugins,
    after: ORDER_OPS_TEST_PLUGINS,
    partitionedSchemas: [...rbac.partitionedSchemas, ORDER_EVENT_SCHEMA],
  });
}

/** The calls the settings API tests share: sign-ins, REST and GraphQL with the client's session, and seeded orders. */
export class SettingsApiKit {
  readonly orders: CodOrdersKit;
  /** Planted orders' ids (also their Vendure order ids, an int column): far above any real one in a test DB. */
  private lastOrderId = 880_000;

  constructor(
    private readonly app: INestApplication,
    readonly client: SimpleGraphQLClient,
  ) {
    this.orders = new CodOrdersKit(app, client);
  }

  /** Test-only direct SQL (test files are outside the data access gate). */
  sql<T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> {
    return sqlOf(this.app)<T>(statement, parameters);
  }

  /** Signs in as the business owner on `store` (its first by default). */
  asOwner(business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<void> {
    return this.orders.signIn(business.owner, store);
  }

  /**
   * Signs in as a new member whose one role holds exactly `grants` on `stores` (every store when omitted), granted by
   * the owner through rbac's API (copy of the offers kit); answers the member's administrator id.
   */
  async asMember(
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ): Promise<string> {
    const code = `m-${randomBytes(4).toString('hex')}`;
    const member = await createMember(this.app, this.client, {
      code,
      business,
      store: business.stores[0],
      permissions: [],
    });
    const [row] = await this.sql<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [
      member.email,
    ]);
    await this.asOwner(business);
    const { createBusinessRole } = await this.gql<{ createBusinessRole: { id: string } }>(CREATE_ROLE, {
      input: { name: `Role ${code}`, grants },
    });
    await this.gql(SET_ACCESS, {
      input: {
        administratorId: String(row?.id),
        roleIds: [createBusinessRole.id],
        storeAccess: stores === undefined ? 'all' : 'selected',
        storeIds: stores?.map((store) => store.id) ?? [],
      },
    });
    this.client.setChannelToken(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await this.orders.signIn(member, stores?.[0] ?? business.stores[0]);
    return String(row?.id);
  }

  /** A GraphQL call with the client's session and channel. */
  gql<T>(document: string, variables: Record<string, unknown> = {}): Promise<T> {
    return this.client.query<T>(gql(document), variables);
  }

  /** A REST call with the client's session and channel; a body goes as JSON, `headers` beside the client's. */
  async rest(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<RestAnswer> {
    const { port } = (this.app.getHttpServer() as Server).address() as AddressInfo;
    const init = { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
    const response = await this.client.fetch(`http://localhost:${String(port)}${path}`, init);
    const text = await response.text();
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
  }

  /** Plants a cancelled order of `store` recording `cancelReasonId`. */
  async cancelledOrder(business: BusinessFixture, store: StoreFixture, cancelReasonId: string): Promise<string> {
    this.lastOrderId += 1;
    const id = String(this.lastOrderId);
    await this.orders.seed({ id, business, store, createdAt: new Date().toISOString(), status: 'Cancelled' });
    await this.sql('UPDATE cod_order SET "cancelReasonId" = $1 WHERE id = $2', [cancelReasonId, id]);
    return id;
  }

  /** The business's activity rows of `action`. */
  async activityCount(business: BusinessFixture, action: string): Promise<number> {
    const [row] = await this.sql<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM activity_log WHERE "businessId" = $1 AND action = $2',
      [business.businessId, action],
    );
    return row?.count ?? 0;
  }
}
