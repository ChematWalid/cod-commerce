import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type InternalSigningKey, signInternalRequest } from '@cod/shared/internal-auth';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlatformInternalAuthPlugin } from '../../platform-internal-auth.plugin';

const KEY: InternalSigningKey = { kid: 'k1', secret: 'synthetic-internal-key-000000000000000000' };
const STRANGERS_KEY: InternalSigningKey = { kid: 'k1', secret: 'synthetic-guessed-key-0000000000000000000' };
const SHOP_PATH = '/shop-api';
const QUERY = JSON.stringify({ query: '{ activeChannel { code } }' });
const OTHER_QUERY = JSON.stringify({ query: '{ activeChannel { token } }' });
const TEN_MINUTES_SECONDS = 600;

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

const signedBy = (key: InternalSigningKey, body: string, at = nowSeconds()): Record<string, string> => ({
  ...signInternalRequest({ method: 'POST', pathWithQuery: SHOP_PATH, body }, key, at),
});

describe('a server with the internal-only guard and no webhooks plugin', () => {
  const { server } = createPluginTestEnvironment({
    plugins: [PlatformInternalAuthPlugin.init({ internalKeys: [KEY] })],
    db: loadPluginTestDbConfig(process.env),
  });

  const call = async (
    path: string,
    headers: Record<string, string> = {},
    body = QUERY,
  ): Promise<{ status: number; text: string }> => {
    const { port } = (server.app.getHttpServer() as Server).address() as AddressInfo;
    const response = await fetch(`http://localhost:${String(port)}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    });
    return { status: response.status, text: await response.text() };
  };

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  });

  afterAll(async () => {
    await server.destroy();
  });

  it.each([SHOP_PATH, '/SHOP-API', `${SHOP_PATH}/`, `${SHOP_PATH}?x=1`, '/store/resolve', '/_internal/anything'])(
    'answers an unsigned call to %s with an empty 404',
    async (path) => {
      expect(await call(path)).toEqual({ status: 404, text: '' });
    },
  );

  it.each([
    ['signed with a guessed secret', () => signedBy(STRANGERS_KEY, QUERY)],
    ['whose body was changed after signing', () => signedBy(KEY, OTHER_QUERY)],
    ['recorded ten minutes ago', () => signedBy(KEY, QUERY, nowSeconds() - TEN_MINUTES_SECONDS)],
  ])('refuses a call %s', async (_what, headers) => {
    expect(await call(SHOP_PATH, headers())).toEqual({ status: 404, text: '' });
  });

  it('lets a correctly signed call reach the Shop API', async () => {
    const answer = await call(SHOP_PATH, signedBy(KEY, QUERY));

    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.text)).toEqual({ data: { activeChannel: { code: '__default_channel__' } } });
  });

  it('leaves the Admin API to its own sign-in', async () => {
    const answer = await call('/admin-api', {}, JSON.stringify({ query: '{ me { id } }' }));

    expect(answer.status).toBe(200);
  });
});
