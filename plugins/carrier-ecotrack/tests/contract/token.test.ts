import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  accountOf,
  METHODS,
  ORIGIN,
  OTHER_ORIGIN,
  type Reply,
  ROUTES,
  settled,
  statusesOf,
  TOKEN,
  world,
} from '../fixtures/ecotrack-world';

const NOT_CHANGEABLE: Reply = { json: { success: false, error: 10_001 } };

/** A world in which the methods send every request they can. */
function talkative() {
  const w = world();
  w.site.on(ROUTES.validate, NOT_CHANGEABLE).on(ROUTES.cancel, NOT_CHANGEABLE).on(ROUTES.statuses, statusesOf([]));
  return w;
}

describe('the token', () => {
  it('is in the header of every request, and in the address of only the two that demand it', async () => {
    // Arrange
    const w = talkative();

    // Act
    for (const { run } of METHODS) await settled(run(w));

    // Assert
    const withToken = w.site.asked.filter(({ url }) => url.href.includes(TOKEN)).map(({ url }) => url.pathname);
    const routes = w.site.asked.map(({ method, url }) => `${method} ${url.pathname}`);
    expect(new Set(w.site.asked.map(({ headers }) => headers['authorization']))).toEqual(new Set([`Bearer ${TOKEN}`]));
    expect(routes).toEqual(expect.arrayContaining(Object.values(ROUTES)));
    expect(new Set(withToken)).toEqual(new Set(['/api/v1/validate/token', '/api/v1/get/orders/status']));
  });

  it.each<[string, Reply]>([
    ['200', { text: TOKEN }],
    ['200 with JSON', { json: { success: false, message: TOKEN, error: TOKEN } }],
    ['401', { status: 401, text: TOKEN }],
    ['404', { status: 404, text: TOKEN }],
    ['422', { status: 422, json: { message: TOKEN, errors: { [TOKEN]: [TOKEN] } } }],
    ['429', { status: 429, headers: { 'retry-after': TOKEN }, text: TOKEN }],
    ['500', { status: 500, text: TOKEN }],
  ])('is in no answer, error or signal when the carrier repeats it under a %s', async (_name, reply) => {
    // Arrange
    const said: string[] = [];

    // Act
    for (const { route, run } of METHODS) {
      const w = world();
      w.site.on(route, reply);
      const answer = await settled(run(w));
      const seen = inspect([answer, w.problems], { depth: null, showHidden: true });
      said.push(seen, String(answer), JSON.stringify([answer, w.problems]));
    }

    // Assert
    expect(said.filter((text) => text.includes(TOKEN))).toEqual([]);
    expect(said).toHaveLength(3 * METHODS.length);
  });

  it("never goes to another account's address, even when both are asked at once", async () => {
    // Arrange
    const w = talkative();
    const mine = accountOf();
    const theirs = accountOf({
      accountId: '8',
      credentials: { apiToken: 'other-login' },
      config: { baseUrl: OTHER_ORIGIN },
    });

    // Act
    await Promise.all(METHODS.flatMap(({ run }) => [mine, theirs].map((account) => settled(run(w, account)))));

    // Assert
    const pairs = w.site.asked.map(({ url, headers }) => `${url.origin} ${headers['authorization'] ?? ''}`);
    const inAddress = w.site.asked
      .filter(({ url }) => url.searchParams.has('api_token'))
      .map(({ url }) => `${url.origin} ${url.searchParams.get('api_token') ?? ''}`);
    expect(new Set(pairs)).toEqual(new Set([`${ORIGIN} Bearer ${TOKEN}`, `${OTHER_ORIGIN} Bearer other-login`]));
    expect(new Set(inAddress)).toEqual(new Set([`${ORIGIN} ${TOKEN}`, `${OTHER_ORIGIN} other-login`]));
  });
});
