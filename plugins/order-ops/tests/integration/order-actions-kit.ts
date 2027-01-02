import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import gql from 'graphql-tag';
import { randomUUID } from 'node:crypto';
import { beforeAll } from 'vitest';
import {
  type IntakeSuite,
  intakeSuite,
  type IntakeSuiteOptions,
} from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_EVENT_SCHEMA } from '../../infrastructure/order-event-schema';
import { OrderOpsPlugin } from '../../order-ops.plugin';
import { CATALOG_IMPORT_TEST_PLUGIN } from './order-ops-kit';
import { orderProcessKit } from './order-process-kit';
import { type RbacModules, type RestAnswer, SettingsApiKit } from './settings-api-kit';

/** A GraphQL call's data, or the first error's code and extensions. */
export interface GqlOutcome {
  readonly code: string | undefined;
  readonly data: Record<string, unknown> | null;
  readonly extensions?: Readonly<Record<string, unknown>>;
}

/** A fresh idempotency key header for one dashboard placement (D4300). */
export const keyed = (key: string = randomUUID()): Record<string, string> => ({ [IDEMPOTENCY_KEY_HEADER]: key });

/** Enough units for every order a file places. */
const stock = { listPrice: 2_500, stockOnHand: 50 } as const;

interface ClientErrorShape {
  readonly response?: {
    readonly errors?: readonly { readonly extensions?: { readonly code?: string } & Record<string, unknown> }[];
  };
}

/**
 * The intake's real server with rbac and order-ops after it, so the order actions run with a buyer's real placed
 * order, the guard, the activity log and the process hooks as on the server.
 */
export const orderActionsSuite = (
  snowflakeWorkerId: number,
  appEnv: string,
  rbac: RbacModules & Pick<IntakeSuiteOptions, 'statementsBeforeStores'>,
): IntakeSuite =>
  intakeSuite(snowflakeWorkerId, appEnv, {
    extra: [...rbac.plugins, CATALOG_IMPORT_TEST_PLUGIN, OrderOpsPlugin, ...(rbac.after ?? [])],
    partitionedSchemas: [...rbac.partitionedSchemas, ORDER_EVENT_SCHEMA],
    ...(rbac.clientIpHeader === undefined ? {} : { clientIpHeader: rbac.clientIpHeader }),
    statementsBeforeStores: rbac.statementsBeforeStores ?? [],
  });

/**
 * The calls the order action tests share: the settings kit's sign-ins and REST/GraphQL calls, the process kit's
 * placement and reads, and one tracked variant per store of both businesses.
 */
export function orderActionsKit(suite: IntakeSuite) {
  const process = orderProcessKit(suite);
  const variants = new Map<string, string>();
  let api: SettingsApiKit | undefined;
  const http = (): SettingsApiKit => {
    api ??= new SettingsApiKit(suite.app, suite.environment.adminClient);
    return api;
  };

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    for (const store of [...a.stores, ...b.stores]) {
      variants.set(store.id, await aTrackedVariant(suite.app, store, `Kaftan ${store.id}`, stock));
    }
  });

  const variantOf = (store: StoreFixture): string => variants.get(store.id) ?? '';

  /** Places `quantity` of the store's variant as a buyer does; the order's public and Vendure ids. */
  const place = (store: StoreFixture, quantity = 1) => process.place(store, variantOf(store), quantity);

  /** A REST call with the signed-in session and its body as a record. */
  const rest = async (method: 'POST' | 'PATCH', path: string, body?: unknown): Promise<RestAnswer> =>
    http().rest(method, path, body);

  /** A GraphQL call answering its data or the first error's code. */
  const gqlCall = async (document: string, variables: Record<string, unknown>): Promise<GqlOutcome> => {
    try {
      const data = await suite.environment.adminClient.query<Record<string, unknown>>(gql(document), variables);
      return { code: undefined, data };
    } catch (error: unknown) {
      const extensions = (error as ClientErrorShape).response?.errors?.[0]?.extensions;
      return { code: extensions?.code, data: null, ...(extensions === undefined ? {} : { extensions }) };
    }
  };

  return { ...process, http, variantOf, place, rest, gql: gqlCall };
}
