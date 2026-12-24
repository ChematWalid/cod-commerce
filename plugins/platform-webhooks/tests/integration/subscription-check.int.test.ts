import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { createTwoBusinesses } from '@cod/testing';
import { Logger } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testAccounts } from '../fixtures/test-handler.plugin';
import { createWebhooksTestEnvironment, initWithAccounts } from './webhooks-kit';

const SNOWFLAKE_WORKER_ID = 1007;

describe('subscription check of the inbound gateway (D5413)', () => {
  const environment = createWebhooksTestEnvironment(SNOWFLAKE_WORKER_ID);
  const { server, adminClient } = environment;

  const get = async (path: string) => {
    const { port } = (server.app.getHttpServer() as Server).address() as AddressInfo;
    const answer = await fetch(`http://localhost:${String(port)}/webhooks/${path}`);
    const headers = Object.fromEntries(answer.headers);
    // The only header that may differ between two refusals.
    delete headers['date'];
    return { status: answer.status, headers, text: await answer.text() };
  };

  beforeAll(async () => {
    await initWithAccounts(environment, () => createTwoBusinesses(adminClient));
  }, 120_000);

  afterAll(async () => {
    await server.destroy();
  });

  it("echoes the token as inert text on each business's own address, and logs none of it", async () => {
    // Arrange
    const logged = (['info', 'warn', 'error', 'debug', 'verbose'] as const).map((level) => vi.spyOn(Logger, level));

    // Act
    const answers = [await get('test/acme-a?challenge=tok-of-a'), await get('test/acme-b?challenge=tok-of-b')];
    await get('test/nobody?challenge=tok-of-c');

    // Assert
    expect(answers.map(({ status, text }) => [status, text])).toEqual([
      [200, 'tok-of-a'],
      [200, 'tok-of-b'],
    ]);
    for (const { headers } of answers) {
      expect(headers['content-type']).toMatch(/^text\/plain/);
      expect(headers['x-content-type-options']).toBe('nosniff');
    }
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toMatch(/tok-of|acme-|nobody/);
  });

  it("stops answering for one business's removed account and keeps the other's", async () => {
    // Arrange
    const ofA = testAccounts.get('acme-a');
    testAccounts.delete('acme-a');

    // Act
    const statuses = [(await get('test/acme-a?challenge=tok')).status, (await get('test/acme-b?challenge=tok')).status];
    if (ofA !== undefined) testAccounts.set('acme-a', ofA);

    // Assert
    expect(statuses).toEqual([404, 200]);
  });

  it('gives every other request one and the same empty 404', async () => {
    // Act
    const answers = [];
    for (const path of [
      'test/nobody?challenge=tok',
      'nobody/acme-a?challenge=tok',
      'test/acme-a',
      'test/acme-a?challenge=',
      'test/acme-a?challenge=%3Cscript%3Ealert(1)%3C/script%3E',
      'test/acme-a?challenge=a%0D%0ASet-Cookie:%20x=1',
      'test/acme-a?challenge=a%00',
      `test/acme-a?challenge=${'x'.repeat(129)}`,
      'test/acme-a?challenge=a&challenge=b',
      'test/acme-a?challenge[]=a',
      'test/acme-a?challenge[toString]=a',
      'test/%00?challenge=tok',
      '__proto__/constructor?challenge=tok',
    ])
      answers.push(await get(path));

    // Assert
    expect(answers[0]).toMatchObject({ status: 404, text: '' });
    for (const answer of answers) expect(answer).toEqual(answers[0]);
  });

  it('refuses an address past its budget, whether the account exists or not', async () => {
    // Act: more than one minute's budget at once
    const { capacity } = RATE_LIMIT_POLICIES['webhook-subscription-ip'];
    const statuses = [];
    for (let sent = 0; sent < capacity + 10; sent += 1)
      statuses.push((await get(`test/${sent % 2 === 0 ? 'acme-a' : 'nobody'}?challenge=tok`)).status);

    // Assert
    expect(statuses.at(-1)).toBe(429);
    expect(statuses.at(-2)).toBe(429);
  });
});
