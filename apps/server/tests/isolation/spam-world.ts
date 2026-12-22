import { randomBytes, randomUUID } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { createTestEnvironment } from '@vendure/testing';
import type { RawResponse } from '../e2e/support/signed-request';
import { sendRaw } from '../e2e/support/signed-request';
import {
  afterE2eInit,
  buildE2eConfig,
  E2E_INITIAL_DATA,
  e2eBullPrefix,
  e2eEnv,
  removeBullKeys,
} from '../e2e/support/e2e-config';
import { type Caller, type Exchange, fieldOf, IsolationHttp, type MatrixRequest } from './http';
import * as intake from './intake-admin-queries';
import {
  acceptedOf,
  aVariant,
  type IntakeBusiness,
  type IntakeWorldPorts,
  provisionIntakeBusiness,
  quotedDraft,
  sqlOf,
  submitTo,
} from './intake-world';
import { CREATE_STORE, STOCK_ACTIVE_CHANNEL, STOCK_CREATE_ADMINISTRATOR, STOCK_CREATE_ROLE } from './seed-operations';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from './storefront-run';

/**
 * The world of the P4.S5 spam API files: businesses A and B with two stores each, a variant per store, the owner's
 * session, and members whose roles cover one store only. Holds come from real storefront submits the spam gate holds
 * (a "test" order on a one-digit number, D4504), so no hold row is planted by SQL.
 */

const ENV = { PLATFORM_DOMAIN: 'localhost' };
const PASSWORD = 'synthetic-p4-spam-api-password';
/** A one-digit mobile: the gate holds it at Standard (JUNK_PHONE). */
export const JUNK_PHONE = '0555555555';
export const JUNK_PHONE_E164 = '+213555555555';

/** A business of the world: its two stores (each an intake business of its own variant) and its owner's session. */
export interface SpamBusiness {
  readonly label: 'A' | 'B';
  readonly businessId: string;
  readonly stores: readonly [IntakeBusiness, IntakeBusiness];
  readonly owner: Caller;
}

/** The booted server and how a test reaches it. */
export interface SpamSuite {
  readonly server: ReturnType<typeof createTestEnvironment>['server'];
  readonly ports: IntakeWorldPorts;
  readonly http: IsolationHttp;
  readonly sql: <T>(statement: string, parameters?: readonly unknown[]) => Promise<T[]>;
  /** Boots the server and builds A and B. */
  init(): Promise<{ a: SpamBusiness; b: SpamBusiness }>;
  destroy(): Promise<void>;
}

const channelOf = (store: IntakeBusiness): NonNullable<MatrixRequest['channel']> => ({
  label: `${store.label}:${store.storeId}`,
  token: store.channelToken,
});

/** Provisions business `label` with its owner, two stores and a variant in each; signs the owner in. */
async function provision(
  world: {
    readonly app: SpamSuite['server']['app'];
    readonly http: IsolationHttp;
    readonly sql: SpamSuite['sql'];
    readonly suffix: string;
  },
  label: 'A' | 'B',
): Promise<SpamBusiness> {
  const { app, http, sql, suffix } = world;
  const first = await provisionIntakeBusiness(app, { label, suffix: `${suffix}s`, password: PASSWORD, price: 3_500 });
  const owner = await http.login(`owner ${label}`, first.ownerEmail, PASSWORD);
  const input = { name: `Spam ${label}2`, subdomain: `p4sp${label.toLowerCase()}2${suffix}`, language: 'fr' };
  const created = fieldOf(await http.graphql(owner, CREATE_STORE, { input }, channelOf(first)), 'createStore') as {
    id: string;
    channelToken: string;
  };
  const [row] = await sql<{ channelId: number }>('SELECT "channelId" FROM store WHERE id = $1', [created.id]);
  if (row === undefined) throw new Error(`store ${created.id} is missing`);
  const variantId = await aVariant(app, row.channelId, `Burnous${label}`, 6_000);
  const second: IntakeBusiness = { ...first, storeId: created.id, channelToken: created.channelToken, variantId };
  return { label, businessId: first.businessId, stores: [first, second], owner };
}

/** A full e2e server on `port` for the spam API file `suite`. */
export function spamSuite(suite: string, port: number): SpamSuite {
  const env = e2eEnv({ env: ENV });
  const { server, adminClient } = createTestEnvironment(buildE2eConfig({}, { suite, port, env: ENV }));
  const key = parseInternalKeys(env.INTERNAL_HMAC_KEYS).find((entry) => entry.kid === env.INTERNAL_HMAC_ACTIVE_KID);
  const ports: IntakeWorldPorts = {
    app: () => server.app,
    send: (call) => {
      if (key === undefined) throw new Error('INTERNAL_HMAC_KEYS holds no active signing key');
      return sendRaw({
        port,
        method: storefrontMethodOf(call),
        path: call.path,
        host: `api.${env.PLATFORM_DOMAIN}`,
        headers: storefrontHeadersOf(key, call),
        body: storefrontBodyOf(call),
      });
    },
  };
  const http = new IsolationHttp(`http://localhost:${String(port)}`);
  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    sqlOf(server.app)<T>(statement, parameters);
  const init = async (): Promise<{ a: SpamBusiness; b: SpamBusiness }> => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(intake.UPDATE_GLOBAL_LANGUAGES);
    const suffix = randomBytes(3).toString('hex');
    const world = { app: server.app, http, sql, suffix };
    return { a: await provision(world, 'A'), b: await provision(world, 'B') };
  };
  const destroy = async (): Promise<void> => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(suite));
  };
  return { server, ports, http, sql, init, destroy };
}

/**
 * A member of `business` whose one role grants `grants` on `store`'s channel only, made through the stock API as the
 * superadmin and linked to the business (as `createMember` does); answers the signed-in session.
 */
export async function storeLimitedMember(
  spam: Pick<SpamSuite, 'http' | 'sql'>,
  business: Pick<SpamBusiness, 'businessId'>,
  store: { readonly label: string; readonly channelToken: string },
  grants: readonly PermissionKey[],
): Promise<Caller> {
  const env = e2eEnv({ env: ENV });
  const superadmin = await spam.http.login('superadmin', env.SUPERADMIN_USERNAME, env.SUPERADMIN_PASSWORD);
  const code = `m-${randomBytes(4).toString('hex')}`;
  const channel = fieldOf(
    await spam.http.graphql(superadmin, STOCK_ACTIVE_CHANNEL, {}, { label: store.label, token: store.channelToken }),
    'activeChannel',
  ) as { id: string };
  const permissions = grants.map(vendurePermissionName);
  const role = fieldOf(
    await spam.http.graphql(superadmin, STOCK_CREATE_ROLE, {
      input: { code, description: code, permissions, channelIds: [channel.id] },
    }),
    'createRole',
  ) as { id: string };
  const email = `${code}@example.test`;
  const adminInput = {
    emailAddress: email,
    firstName: code,
    lastName: 'Member',
    password: PASSWORD,
    roleIds: [role.id],
  };
  const administrator = fieldOf(
    await spam.http.graphql(superadmin, STOCK_CREATE_ADMINISTRATOR, { input: adminInput }),
    'createAdministrator',
  ) as { id: string };
  await spam.sql('UPDATE "administrator" SET "customFieldsBusinessid" = $1 WHERE "id" = $2', [
    business.businessId,
    administrator.id.replace(/^T_/u, ''),
  ]);
  return spam.http.login(`member ${code}`, email, PASSWORD);
}

/** A REST call as `caller` with `store` as the active channel. */
export function restAs(
  spam: SpamSuite,
  caller: Caller,
  store: IntakeBusiness,
  request: Pick<MatrixRequest, 'method' | 'path' | 'body' | 'rawBody' | 'headers'>,
): Promise<Exchange> {
  return spam.http.send({ ...request, caller, channel: channelOf(store) });
}

/** A "test" order on the junk number in `store` from `deviceId` (a new one when none): the gate holds it; its id. */
export async function holdIn(spam: SpamSuite, store: IntakeBusiness, deviceId: string = randomUUID()): Promise<string> {
  const draft = await quotedDraft(spam.ports, store, { phone: JUNK_PHONE });
  const client = (draft['orderClient'] ?? {}) as Record<string, unknown>;
  const body = { ...draft, deviceId, orderClient: { ...client, name: 'test' } };
  const answer = acceptedOf(await submitTo(spam.ports, store.storeId, body));
  if (answer.track !== null) throw new Error(`the submit in ${store.storeId} was placed, not held`);
  return answer.id;
}

/** A plain submit of `quantity` (1) units on `phone` in `store` from `deviceId`: the raw answer (201 placed or held, 403 refused). */
export async function submitFrom(
  spam: SpamSuite,
  store: IntakeBusiness,
  spec: { readonly phone: string; readonly deviceId?: string; readonly quantity?: number },
): Promise<RawResponse> {
  const draft = await quotedDraft(spam.ports, store, {
    phone: spec.phone,
    ...(spec.quantity === undefined ? {} : { quantity: spec.quantity }),
  });
  return submitTo(spam.ports, store.storeId, { ...draft, deviceId: spec.deviceId ?? randomUUID() });
}
