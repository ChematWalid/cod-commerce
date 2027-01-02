import { CARRIER_ROUTES, CarrierAuthError, CarrierUnavailableError } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CarrierAccounts, CarrierCalls } from '../../index';
import { ANSWERING_HTTP, askingTheCarrier } from '../fixtures/answering-http';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody, TOKEN_ONE, TOKEN_TWO } from './endpoint-registry';

vi.mock('../../infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: (signal: AbortSignal) => ANSWERING_HTTP(signal),
}));

/** One window of the catalogue's rate, so a test starts with a full bucket. */
const BUCKET_WINDOW_MS = 1_100;
/** The failures that open a breaker (D103), as many as the bucket holds. */
const OUTAGES = 5;

const { server, adminClient } = carriersTestEnvironment(973);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;
let calls: CarrierCalls;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
  calls = server.app.get(CarrierCalls);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const connect = async (): Promise<string> => {
  await kit.asOwner(fixtures.a);
  return (await kit.connect(connectBody())).id;
};
const statusOf = async (id: string): Promise<unknown> =>
  (await kit.sql<{ status: string }>('SELECT status FROM carrier_account WHERE id = $1', [id]))[0]?.status;
const answer = () => Promise.resolve('T-1');
const refuse = () => Promise.reject(new CarrierAuthError());
const failure = (kind: string) => ({ ok: false, failure: { kind } });

describe('CarrierCalls on the real limiter, breaker and accounts', { timeout: TEST_TIMEOUT_MS }, () => {
  it("reveals the account's credentials to the work, and only in its own business", async () => {
    // Arrange
    const id = await connect();
    const tokenOf = (_adapter: unknown, account: { credentials: Readonly<Record<string, string>> }) =>
      Promise.resolve(account.credentials['token']);

    // Act
    const own = await calls.call(await kit.scopeOf(fixtures.a), id, tokenOf);
    const foreign = await calls.call(await kit.scopeOf(fixtures.b), id, tokenOf);

    // Assert
    expect(own).toEqual({ ok: true, value: TOKEN_ONE });
    expect(foreign).toEqual(failure('account_missing'));
  });

  it('marks refused credentials, asks no more, and starts again once they are saved', async () => {
    // Arrange
    const id = await connect();
    const scope = await kit.scopeOf(fixtures.a);

    // Act
    const first = await calls.call(scope, id, refuse);
    const marked = await statusOf(id);
    const second = await calls.call(scope, id, answer);
    await kit.rest('PATCH', pathOf(CARRIER_ROUTES.account, id), { fields: { token: TOKEN_TWO } });
    const renewed = await calls.call(scope, id, answer);

    // Assert
    expect([first, marked, second]).toEqual([failure('auth'), 'auth_failed', failure('auth')]);
    expect(renewed).toEqual({ ok: true, value: 'T-1' });
  });

  it('leaves credentials saved during the refused call alone (M4)', async () => {
    // Arrange
    const id = await connect();

    // Act
    const result = await calls.call(await kit.scopeOf(fixtures.a), id, async () => {
      await kit.rest('PATCH', pathOf(CARRIER_ROUTES.account, id), { fields: { token: TOKEN_TWO } });
      return refuse();
    });

    // Assert
    expect(result).toEqual(failure('auth'));
    expect(await statusOf(id)).toBe('active');
  });

  it('opens the breaker of one account after an outage, and of no other', async () => {
    // Arrange
    const [down, up] = [await connect(), await connect()];
    const scope = await kit.scopeOf(fixtures.a);
    for (let i = 0; i < OUTAGES; i += 1) {
      await calls.call(scope, down, () => Promise.reject(new CarrierUnavailableError()));
    }
    await new Promise((resolve) => setTimeout(resolve, BUCKET_WINDOW_MS));

    // Act
    const results = [await calls.call(scope, down, answer), await calls.call(scope, up, answer)];

    // Assert
    expect(results).toEqual([failure('breaker_open'), { ok: true, value: 'T-1' }]);
  });

  it('notes since when the carrier of one account is silent, until it answers or signs a webhook (issue 746)', async () => {
    // Arrange
    const [id, other] = [await connect(), await connect()];
    const scope = await kit.scopeOf(fixtures.a);
    const scopeOfB = await kit.scopeOf(fixtures.b);
    const silenceOf = (account: string) =>
      kit.sql<{ silentSince: Date | null; unansweredAt: Date | null }>(
        'SELECT "silentSince", "unansweredAt" FROM carrier_account WHERE id = $1',
        [account],
      );
    const away = () => Promise.reject(new CarrierUnavailableError());
    const began = new Date(Date.now() - 20 * 86_400_000);
    const last = new Date(Date.now() - 7_200_000);
    const silent = () =>
      kit.sql('UPDATE carrier_account SET "silentSince" = $2, "unansweredAt" = $3 WHERE id = $1', [id, began, last]);
    const accounts = server.app.get(CarrierAccounts);

    // Act
    await calls.call(scope, id, away);
    const [first] = await silenceOf(id);
    await silent();
    await Promise.all([calls.call(scope, id, away), calls.call(scope, id, away)]);
    const [goesOn] = await silenceOf(id);
    await calls.call(scope, id, answer);
    const [unasked] = await silenceOf(id);
    await calls.call(scope, id, askingTheCarrier);
    const [answered] = await silenceOf(id);
    await silent();
    await accounts.heardFrom(scopeOfB, id, new Date());
    await accounts.heardFrom(scope, id, new Date(began.getTime() - 1));
    const [unheard] = await silenceOf(id);
    await accounts.heardFrom(scope, id, new Date());

    // Assert
    const none = { silentSince: null, unansweredAt: null };
    expect(first?.silentSince).toBeInstanceOf(Date);
    expect(first?.unansweredAt).toEqual(first?.silentSince);
    expect(goesOn?.silentSince).toEqual(began);
    expect(goesOn?.unansweredAt?.getTime()).toBeGreaterThan(last.getTime());
    expect(unasked).toEqual(goesOn);
    expect(answered).toEqual(none);
    expect(unheard).toEqual({ silentSince: began, unansweredAt: last });
    expect([await silenceOf(id), await silenceOf(other)]).toEqual([[none], [none]]);
  });

  it("holds an account to its system's rate from the catalogue", async () => {
    // Arrange
    const id = await connect();
    const scope = await kit.scopeOf(fixtures.a);

    // Act
    const results = await Promise.all(Array.from({ length: 20 }, () => calls.call(scope, id, answer)));

    // Assert
    const refused = results.filter((result) => !result.ok);
    expect(results.length - refused.length).toBeGreaterThanOrEqual(OUTAGES);
    expect(refused.length).toBeGreaterThan(0);
    for (const result of refused)
      expect(result).toEqual({ ok: false, failure: { kind: 'bucket_empty', retryAfterSeconds: 1 } });
  });

  it('answers a credential that can no longer be decrypted', async () => {
    // Arrange
    const id = await connect();
    await kit.sql(`UPDATE tenant_secret SET ciphertext = '\\x00' WHERE ref = $1`, [`${id}.token`]);

    // Act
    const result = await calls.call(await kit.scopeOf(fixtures.a), id, answer);

    // Assert
    expect(result).toEqual(failure('credentials_unreadable'));
  });

  it('makes no call for a suspended business, whose webhooks still find the account', async () => {
    // Arrange
    const id = await connect();
    const [account] = await kit.sql<{ webhookKey: string; system: string }>(
      'SELECT "webhookKey", system FROM carrier_account WHERE id = $1',
      [id],
    );
    const scope = await kit.scopeOf(fixtures.a);
    await kit.sql(`UPDATE business SET status = 'suspended' WHERE id = $1`, [fixtures.a.businessId]);

    // Act
    const result = await calls.call(scope, id, answer);
    const found = await server.app.get(CarrierAccounts).byWebhookKey(account?.system ?? '', account?.webhookKey ?? '');
    await kit.sql(`UPDATE business SET status = 'active' WHERE id = $1`, [fixtures.a.businessId]);

    // Assert
    expect(result).toEqual(failure('business_suspended'));
    expect(found).toMatchObject({ accountId: id });
  });
});
