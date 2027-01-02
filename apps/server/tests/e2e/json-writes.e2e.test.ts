import { FlagSeedService } from '@cod/plugin-platform-flags';
import { REQUEST_ERROR_CODES } from '@cod/shared';
import { type InternalSigningKey, parseInternalKeys } from '@cod/shared/internal-auth';
import { ModulesContainer } from '@nestjs/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Caller, CHANNEL_TOKEN_HEADER, fieldOf, IsolationHttp } from '../isolation/http';
import { DEMO_SECRET, OFFER_PLATFORM_LANGUAGES, PROVISION_BUSINESS, SET_SECRET } from '../isolation/seed-operations';
import { demoSignature } from '../isolation/world';
import { controllersOf, type WriteRoute, writeRoutesOf } from '../support/write-routes';
import {
  afterE2eInit,
  buildE2eConfig,
  E2E_INITIAL_DATA,
  e2eBullPrefix,
  e2eEnv,
  removeBullKeys,
} from './support/e2e-config';
import { E2E_PORTS } from './support/ports';
import { type RawResponse, sendRaw, signedHeaders } from './support/signed-request';

const SUITE = 'json-writes';
const PORT = E2E_PORTS.jsonWrites;
const KEYS = 'k1:synthetic-internal-e2e-secret-000000000000';
const KEY = parseInternalKeys(KEYS)[0] as InternalSigningKey;
const ENV = { INTERNAL_HMAC_KEYS: KEYS, INTERNAL_HMAC_ACTIVE_KID: 'k1', PLATFORM_DEMO_HANDLERS: 'true' };
const OWNER_PASSWORD = 'synthetic-owner-password';
const SWEEP_TIMEOUT_MS = 180_000;
const STOREFRONT_PREFIX = '/store/';
const JSON_TYPE = 'application/json';
const FOREIGN_BODIES = [
  ['text/plain', '{}'],
  ['text/plain; application/json', '{}'],
  ['application/x-www-form-urlencoded', 'name=value'],
] as const;

interface ShopFixture {
  readonly owner: Caller;
  readonly storeId: string;
  readonly subdomain: string;
  readonly channelToken: string;
}

describe('every REST write on the real server (D6363)', () => {
  const config = buildE2eConfig({}, { suite: SUITE, port: PORT, env: ENV });
  const { server } = createTestEnvironment(config);
  const http = new IsolationHttp(`http://localhost:${String(PORT)}`);
  const env = e2eEnv({ env: ENV });
  const writes = writeRoutesOf(controllersOf(config.plugins));
  const webhookSecret = 'synthetic-demo-signing-secret';
  let shop: ShopFixture;

  const channel = () => ({ label: 'the store', token: shop.channelToken });
  const ownerHeaders = (): Record<string, string> => ({
    authorization: `Bearer ${shop.owner.token ?? ''}`,
    [CHANNEL_TOKEN_HEADER]: shop.channelToken,
  });

  function send(method: string, path: string, type: string, body: string): Promise<RawResponse> {
    const call = { method, path, body };
    const identity = path.startsWith(STOREFRONT_PREFIX) ? signedHeaders(KEY, call, { storeId: shop.storeId }) : {};
    return sendRaw({ ...call, port: PORT, host: 'api.localhost', headers: { ...identity, 'content-type': type } });
  }

  function sendAsOwner(method: string, path: string, type: string, body: string): Promise<RawResponse> {
    const headers = { ...ownerHeaders(), 'content-type': type };
    return sendRaw({ method, path, body, port: PORT, host: 'api.localhost', headers });
  }

  async function notRefused(route: WriteRoute): Promise<string[]> {
    const path = route.path.replaceAll(/:\w+/gu, '1');
    const wrong: string[] = [];
    for (const [type, body] of FOREIGN_BODIES) {
      const { status, body: answer } = await (route.isPublic ? send : sendAsOwner)(route.method, path, type, body);
      if (status === 415 && answer.includes(REQUEST_ERROR_CODES.JSON_REQUIRED)) continue;
      wrong.push(`${route.route} as ${type}: ${String(status)} ${answer.slice(0, 120)}`);
    }
    return wrong;
  }

  async function openShop(): Promise<ShopFixture> {
    const superadmin = await http.login('superadmin', env.SUPERADMIN_USERNAME, env.SUPERADMIN_PASSWORD);
    fieldOf(await http.graphql(superadmin, OFFER_PLATFORM_LANGUAGES), 'updateGlobalSettings');
    const email = `json-writes-${Date.now().toString(36)}@example.test`;
    const input = {
      name: 'Json writes SARL',
      owner: { emailAddress: email, firstName: 'Json', lastName: 'Owner', password: OWNER_PASSWORD },
      store: { name: 'Json writes', subdomain: `json-${Date.now().toString(36)}`, language: 'ar' },
    };
    const answer = await http.graphql(superadmin, PROVISION_BUSINESS, { input });
    const { store } = fieldOf(answer, 'provisionBusiness') as {
      store: { id: string; subdomain: string; channelToken: string };
    };
    const owner = await http.login('owner', email, OWNER_PASSWORD);
    return { owner, storeId: store.id, subdomain: store.subdomain, channelToken: store.channelToken };
  }

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(FlagSeedService).converge();
    shop = await openShop();
    const input = { ...DEMO_SECRET, value: webhookSecret };
    fieldOf(await http.graphql(shop.owner, SET_SECRET, { input }, channel()), 'setTenantSecret');
  });

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('is in the list that the reviewed exceptions are checked on', () => {
    // Act
    const modules = [...server.app.get(ModulesContainer).values()];
    const served = modules.flatMap(({ controllers }) => [...controllers.values()].map(({ metatype }) => metatype));

    // Assert
    const routes = writeRoutesOf([...new Set(served)] as Parameters<typeof writeRoutesOf>[0]);
    expect(routes.map(({ route }) => route)).toEqual(writes.map(({ route }) => route));
  });

  it(
    'answers 415 to plain text and to a form, with a session or without one',
    async () => {
      // Act
      const wrong: string[] = [];
      for (const route of writes.filter(({ takesOnlyJson }) => takesOnlyJson)) wrong.push(...(await notRefused(route)));

      // Assert
      expect(wrong).toEqual([]);
    },
    SWEEP_TIMEOUT_MS,
  );

  it('reaches its handler once it says JSON, also without a body', async () => {
    // Act
    const lowerCase = await sendAsOwner('DELETE', '/employees/1', JSON_TYPE, '');
    const upperCase = await sendAsOwner('DELETE', '/employees/1', 'APPLICATION/JSON; charset=utf-8', '');

    // Assert
    expect(
      [lowerCase, upperCase].map(({ status, body }) => [status, (JSON.parse(body) as { code: string }).code]),
    ).toEqual([
      [404, 'team.member-not-found'],
      [404, 'team.member-not-found'],
    ]);
  });

  it('still takes a signed webhook of any type', async () => {
    // Arrange
    const body = '{"event":"json-writes"}';
    const headers = {
      'content-type': 'text/plain',
      'x-demo-signature': demoSignature(webhookSecret, body),
      'x-demo-event-id': 'json-writes-1',
    };

    // Act
    const path = `/webhooks/demo/${shop.subdomain}`;
    const accepted = await sendRaw({ method: 'POST', path, body, port: PORT, host: 'api.localhost', headers });

    // Assert
    expect(accepted).toMatchObject({ status: 200, body: '{"status":"accepted"}' });
  });

  it('leaves the type of a CSV import to the import itself', async () => {
    // Act
    const path = '/delivery-fees/1/import';
    const csv = await sendAsOwner('POST', path, 'text/csv', 'province,price\r\n');
    const refused = await Promise.all(
      ['text/plain', JSON_TYPE, 'application/x-www-form-urlencoded'].map((type) =>
        sendAsOwner('POST', path, type, '{}'),
      ),
    );

    // Assert
    const codeOf = ({ status, body }: RawResponse) => [status, (JSON.parse(body) as { code: string }).code];
    expect(codeOf(csv)).toEqual([404, 'delivery-pricing.not-found']);
    expect(refused.map(codeOf)).toEqual(Array.from({ length: 3 }, () => [400, 'delivery-pricing.csv-invalid-file']));
  });
});
