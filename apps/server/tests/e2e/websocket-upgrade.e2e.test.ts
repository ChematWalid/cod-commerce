import { once } from 'node:events';
import { type IncomingMessage, request } from 'node:http';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildE2eConfig, E2E_INITIAL_DATA, e2eBullPrefix, removeBullKeys } from './support/e2e-config';
import { E2E_PORTS } from './support/ports';

const SUITE = 'websocket-upgrade';
const PORT = E2E_PORTS.websocketUpgrade;
const SWITCHING_PROTOCOLS = 101;
const UPGRADE_HEADERS = {
  Connection: 'Upgrade',
  Upgrade: 'websocket',
  'Sec-WebSocket-Version': '13',
  'Sec-WebSocket-Key': Buffer.from('sixteen byte key').toString('base64'),
  'Sec-WebSocket-Protocol': 'graphql-transport-ws',
};

async function statusOfUpgrade(path: string): Promise<number | undefined> {
  const upgrade = request({ host: 'localhost', port: PORT, path, headers: UPGRADE_HEADERS });
  const answered = Promise.race([once(upgrade, 'upgrade'), once(upgrade, 'response')]);
  upgrade.end();
  const [answer] = (await answered) as [IncomingMessage];
  answer.destroy();
  return answer.statusCode;
}

describe('WebSocket upgrades on the API server (issue 867)', () => {
  const { server } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT }));

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
  });

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it.each(['/admin-api', '/shop-api', '/'])('are not accepted at %s', async (path) => {
    const status = await statusOfUpgrade(path);

    expect(status).toBeGreaterThanOrEqual(200);
    expect(status).not.toBe(SWITCHING_PROTOCOLS);
  });
});
