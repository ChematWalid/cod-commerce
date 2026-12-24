import { type RateLimitDecision, RateLimiter } from '@cod/plugin-rate-limit';
import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  CARRIER_LIMITS,
  type CarrierCatalogueView,
  CARRIER_ROUTES as R,
} from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FAKE_SYSTEM } from '../fixtures/fake-carrier';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody, ROUTE_REGISTRY, routeKey, TOKEN_ONE } from './endpoint-registry';

const { server, adminClient } = carriersTestEnvironment(971);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const accountRows = (businessId: string) =>
  kit.sql('SELECT * FROM carrier_account WHERE "businessId" = $1 ORDER BY id', [businessId]);

describe('the carrier account routes (D5102 to D5106)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('answers the catalogue, with a form only for a system whose adapter is registered', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);

    // Act
    const answer = await kit.rest('GET', R.catalogue);

    // Assert
    const systems = (answer.body as unknown as CarrierCatalogueView).families.flatMap((family) => family.systems);
    expect(answer.status).toBe(200);
    expect(systems.find((system) => system.key === FAKE_SYSTEM)).toMatchObject({
      status: 'available',
      form: expect.arrayContaining([expect.objectContaining({ key: 'token', kind: 'secret' })]) as unknown,
      capabilities: { webhook: true },
    });
    expect(systems.find((system) => system.key === 'noest')).not.toHaveProperty('form');
  });

  it('connects two accounts of one system, lists them and names the changes in the activity log', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);

    // Act
    const first = await kit.connect(connectBody({ name: 'Algiers', overweightAllowanceKg: 5, overweightRate: 50 }));
    const second = await kit.connect(connectBody({ name: 'Oran' }));
    const edited = await kit.rest('PATCH', pathOf(R.account, second.id), {
      name: 'Oran 2',
      fields: { branch: 'west' },
    });
    const rates = await kit.rest('PUT', pathOf(R.refundRates, second.id), { home: 200, desk: null });
    const listed = await kit.rest('GET', R.accounts);

    // Assert
    expect(first).toEqual({
      id: first.id,
      system: FAKE_SYSTEM,
      name: 'Algiers',
      status: 'active',
      credentialsUnchecked: false,
      autoValidate: false,
      writeOpeningNote: true,
      openingAllowed: true,
      overweightAllowanceKg: 5,
      overweightRate: 50,
      volumetricAllowance: null,
      refundRates: { home: null, desk: null },
      assignee: null,
      config: { baseUrl: 'https://api.example.dz' },
      credentials: {
        token: { isSet: true, last4: TOKEN_ONE.slice(-4) },
        webhookSecret: { isSet: false, last4: null },
      },
      webhookKey: expect.stringMatching(/^[0-9a-f]{32}$/) as unknown,
      createdAt: expect.any(String) as unknown,
      updatedAt: expect.any(String) as unknown,
    });
    expect(edited.body).toMatchObject({
      name: 'Oran 2',
      config: { baseUrl: 'https://api.example.dz', branch: 'west' },
    });
    expect(rates.body).toMatchObject({ refundRates: { home: 200, desk: null } });
    expect(listed.body).toEqual([first, rates.body]);
    const log = await kit.sql(
      `SELECT action, diff FROM activity_log WHERE "businessId" = $1 AND "entityType" = 'carrier-account'
       AND "entityId" = $2 ORDER BY id`,
      [a.businessId, second.id],
    );
    expect(log).toEqual([
      { action: 'delivery.carrier-account.connected', diff: { system: FAKE_SYSTEM, name: 'Oran' } },
      {
        action: 'delivery.carrier-account.updated',
        diff: { system: FAKE_SYSTEM, name: 'Oran 2', changedFields: ['name', 'branch'] },
      },
      { action: 'delivery.carrier-account.refund-rates-updated', diff: { system: FAKE_SYSTEM, name: 'Oran 2' } },
    ]);
  });

  it('names a missing required field and an unknown key (400), and refuses a bad body or system (422)', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const post = (extra: Record<string, unknown>) => kit.rest('POST', R.accounts, connectBody(extra));

    // Act
    const missing = await post({ fields: { baseUrl: 'https://api.example.dz' } });
    const unknown = await post({ fields: { token: 't', baseUrl: 'https://api.example.dz', nope: 'leaky-value' } });
    const bodies = [await post({ overweightRate: -1 }), await post({ webhookKey: 'mine' })];
    const system = await post({ system: 'noest' });

    // Assert
    expect(missing).toMatchObject({
      status: 400,
      body: { code: C.FIELDS_INVALID, fields: [{ field: 'token', problem: 'required' }] },
    });
    expect(unknown).toMatchObject({ status: 400, body: { fields: [{ field: 'nope', problem: 'unknown' }] } });
    expect(unknown.text).not.toContain('leaky-value');
    expect(bodies.map((answer) => [answer.status, answer.body['code']])).toEqual([
      [422, C.INVALID_INPUT],
      [422, C.INVALID_INPUT],
    ]);
    expect(system).toMatchObject({ status: 422, body: { code: C.SYSTEM_UNAVAILABLE } });
    expect(system.body['message']).not.toBe(C.SYSTEM_UNAVAILABLE);
  });

  it.each(['No\u0000rth', 'North\ud800'])(
    'refuses %j in the name (422) and in a field (400), on connect and edit',
    async (bad) => {
      // Arrange
      await kit.asOwner(fixtures.a);
      const { id } = await kit.connect(connectBody());
      const path = pathOf(R.account, id);

      // Act
      const answers = [
        await kit.rest('POST', R.accounts, connectBody({ name: bad })),
        await kit.rest('PATCH', path, { name: bad }),
        await kit.rest('POST', R.accounts, connectBody({ fields: { token: bad, baseUrl: 'https://api.example.dz' } })),
        await kit.rest('PATCH', path, { fields: { branch: bad } }),
      ];

      // Assert
      expect(answers.map((answer) => [answer.status, answer.body['code']])).toEqual([
        [422, C.INVALID_INPUT],
        [422, C.INVALID_INPUT],
        [400, C.FIELDS_INVALID],
        [400, C.FIELDS_INVALID],
      ]);
    },
  );

  it('shows the webhook key only to a caller who may edit carriers on every store', async () => {
    // Arrange
    const { b } = fixtures;
    await kit.asOwner(b);
    const { id, webhookKey } = await kit.connect(connectBody());
    const path = pathOf(R.account, id);

    // Act
    await kit.asMember(b, ['delivery.carriers.view']);
    const viewer = [await kit.rest('GET', path), await kit.rest('GET', R.accounts)];
    await kit.asMember(b, ['delivery.carriers.view', 'delivery.carriers.edit'], [b.stores[0]]);
    const oneStore = await kit.rest('GET', path);
    await kit.asMember(b, ['delivery.carriers.view', 'delivery.carriers.edit']);
    const editor = await kit.rest('GET', path);

    // Assert
    expect(webhookKey).not.toBeNull();
    for (const answer of [...viewer, oneStore]) {
      expect(answer.status).toBe(200);
      expect(answer.text).not.toContain(webhookKey);
    }
    expect(editor.body['webhookKey']).toBe(webhookKey);
  });
});

describe('who may use the carrier account routes', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(ROUTE_REGISTRY.map((entry) => [routeKey(entry), entry] as const))(
    '%s refuses a member without its permission',
    async (_key, { method, route, access, body }) => {
      // Arrange: a member who holds the other three keys
      const { a } = fixtures;
      const keys = ['view', 'connect', 'edit', 'delete'].map((key) => `delivery.carriers.${key}` as typeof access);
      await kit.asOwner(a);
      const { id } = await kit.connect(connectBody());
      const before = await accountRows(a.businessId);
      await kit.asMember(
        a,
        keys.filter((key) => key !== access),
      );

      // Act
      const denied = await kit.rest(method, pathOf(route, id), body);

      // Assert
      expect(denied.status).toBe(403);
      expect(await accountRows(a.businessId)).toEqual(before);
    },
  );

  it.each(ROUTE_REGISTRY.filter((entry) => entry.method !== 'GET').map((entry) => [routeKey(entry), entry] as const))(
    '%s refuses a member who holds its permission on one store of two',
    async (_key, { method, route, access, body }) => {
      // Arrange
      const { a } = fixtures;
      await kit.asOwner(a);
      const { id } = await kit.connect(connectBody());
      const before = await accountRows(a.businessId);
      await kit.asMember(a, [access, 'delivery.carriers.view'], [a.stores[0]]);

      // Act
      const denied = await kit.rest(method, pathOf(route, id), body);

      // Assert
      expect(denied.status).toBe(403);
      expect(await accountRows(a.businessId)).toEqual(before);
    },
  );

  it.each(
    ROUTE_REGISTRY.filter((entry) => entry.notFound !== undefined).map((entry) => [routeKey(entry), entry] as const),
  )("%s answers 404 for another business's account and changes nothing", async (_key, entry) => {
    // Arrange
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const before = await accountRows(a.businessId);
    await kit.asOwner(b);

    // Act
    const foreign = await kit.rest(entry.method, pathOf(entry.route, id), entry.body);
    const malformed = await kit.rest(entry.method, pathOf(entry.route, 'x1'), entry.body);

    // Assert
    for (const answer of [foreign, malformed])
      expect(answer).toMatchObject({ status: 404, body: { code: entry.notFound } });
    expect(await accountRows(a.businessId)).toEqual(before);
  });

  it("lists only the caller's own accounts", async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const ofA = await kit.connect(connectBody());

    // Act
    await kit.asOwner(b);
    const listed = await kit.rest('GET', R.accounts);

    // Assert
    expect(listed.status).toBe(200);
    expect(listed.text).not.toContain(ofA.id);
  });

  it("limits how often a business may try credentials, and never another business's", async () => {
    // Arrange: the budget is spent on edits that type them
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const limiter = server.app.get(RateLimiter);
    const consumeRule = limiter.consumeRule.bind(limiter);
    const asked: unknown[] = [];
    const spent = vi.spyOn(limiter, 'consumeRule').mockImplementation((rule, key): Promise<RateLimitDecision> => {
      if (!key.startsWith('carrier-credentials:')) return consumeRule(rule, key);
      asked.push([rule, key]);
      return Promise.resolve({ allowed: false, retryAfterSeconds: 42, exhausted: true });
    });

    // Act
    const connecting = await kit.rest('POST', R.accounts, connectBody());
    const typing = await kit.rest('PATCH', pathOf(R.account, id), { fields: { token: TOKEN_ONE } });
    const renaming = await kit.rest('PATCH', pathOf(R.account, id), { name: 'Renamed' });
    await kit.asOwner(b);
    await kit.rest('POST', R.accounts, connectBody());
    spent.mockRestore();

    // Assert
    expect(connecting).toMatchObject({ status: 429, body: { retryAfterSeconds: 42 } });
    expect(typing.status).toBe(429);
    expect(renaming.status).toBe(200);
    const rule = { ...CARRIER_LIMITS.credentialChecks, outage: 'in-process' };
    expect(asked).toEqual([a, a, b].map(({ businessId }) => [rule, `carrier-credentials:${businessId}`]));
  });
});
