import { TenantSecretService } from '@cod/plugin-platform-secrets';
import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  CARRIER_ROUTES as R,
  type CarrierAccountDetails,
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierUnavailableError,
} from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { Logger, NoopLogger, TransactionalConnection } from '@vendure/core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CarrierAccounts } from '../../index';
import { RecordingLogger } from '../fixtures/recording-logger';
import {
  BOOT_TIMEOUT_MS,
  carriersKit,
  carriersTestEnvironment,
  fakeCarrier,
  pathOf,
  TEST_TIMEOUT_MS,
} from './carriers-kit';
import { connectBody, TOKEN_ONE, TOKEN_TWO } from './endpoint-registry';

const BASE_URL = 'https://api.example.dz';
/** A value both tokens share, so no slice of one passes unseen. */
const TOKEN_MARK = 'synthetic-carrier-token';

const { server, adminClient } = carriersTestEnvironment(972);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterEach(() => {
  fakeCarrier.onCheck = () => Promise.resolve();
  Logger.useLogger(new NoopLogger());
});

afterAll(async () => {
  await server.destroy();
});

const reveal = async (accountId: string, key = 'token'): Promise<string> =>
  server.app.get(TenantSecretService).reveal(await kit.scopeOf(fixtures.a), 'carrier', `${accountId}.${key}`);

const versionOf = async (id: string): Promise<unknown> =>
  (await kit.sql('SELECT status, "credentialsVersion" FROM carrier_account WHERE id = $1', [id]))[0];

/** The base64 and hex a value could hide in, beside itself. */
const encodingsOf = (value: string): string[] => [
  value,
  Buffer.from(value).toString('base64').replace(/=+$/, ''),
  Buffer.from(value).toString('hex'),
];

describe('carrier credentials (D5104)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('stores ciphertext only, reveals the value to the server, and keeps it on an edit without the field', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());

    // Act
    const renamed = await kit.rest('PATCH', pathOf(R.account, id), { name: 'Renamed', fields: { token: '' } });

    // Assert
    const [row] = await kit.sql<{ ciphertext: Buffer; last4: string }>(
      `SELECT * FROM tenant_secret WHERE provider = 'carrier' AND ref = $1`,
      [`${id}.token`],
    );
    expect(renamed.status).toBe(200);
    expect(row?.ciphertext.length).toBeGreaterThan(0);
    expect(row?.ciphertext.toString('latin1')).not.toContain(TOKEN_MARK);
    expect(JSON.stringify(await kit.sql('SELECT * FROM carrier_account WHERE id = $1', [id]))).not.toContain(
      TOKEN_MARK,
    );
    expect(await reveal(id)).toBe(TOKEN_ONE);
    expect(await versionOf(id)).toEqual({ status: 'active', credentialsVersion: 0 });
  });

  it('replaces a credential, raises the version and makes a refused account active again', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());
    await kit.sql(`UPDATE carrier_account SET status = 'auth_failed' WHERE id = $1`, [id]);

    // Act
    const saved = await kit.rest('PATCH', pathOf(R.account, id), { fields: { token: TOKEN_TWO } });

    // Assert
    expect(saved.body).toMatchObject({ status: 'active', credentials: { token: { last4: TOKEN_TWO.slice(-4) } } });
    expect(await reveal(id)).toBe(TOKEN_TWO);
    expect(await versionOf(id)).toEqual({ status: 'active', credentialsVersion: 1 });
  });

  it('saves nothing the carrier refuses, and saves through an outage', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());
    const path = pathOf(R.account, id);

    // Act
    fakeCarrier.onCheck = () => Promise.reject(new CarrierAuthError());
    const refused = await kit.rest('PATCH', path, { fields: { token: TOKEN_TWO } });
    const afterRefusal = await reveal(id);
    fakeCarrier.onCheck = () => Promise.reject(new CarrierUnavailableError());
    const saved = await kit.rest('PATCH', path, { fields: { token: TOKEN_TWO } });

    // Assert
    expect(refused).toMatchObject({ status: 422, body: { code: C.AUTH_FAILED } });
    expect(refused.text).not.toContain(TOKEN_MARK);
    expect(afterRefusal).toBe(TOKEN_ONE);
    expect(saved.status).toBe(200);
    expect(await reveal(id)).toBe(TOKEN_TWO);
  });

  it('answers that a new account was saved but not checked, and lists it so until a check succeeds', async () => {
    // Arrange: a 403 the adapter cannot read reaches the check as "no usable answer"
    await kit.asOwner(fixtures.a);
    fakeCarrier.onCheck = () => Promise.reject(new CarrierNoAnswerError());

    // Act
    const { id, ...connected } = await kit.connect(connectBody());

    // Assert
    expect(connected).toMatchObject({ status: 'active', credentialsUnchecked: true });
    const listed = (await kit.rest('GET', R.accounts)).body as unknown as CarrierAccountDetails[];
    expect(listed.find((account) => account.id === id)?.credentialsUnchecked).toBe(true);

    // Act
    fakeCarrier.onCheck = () => Promise.resolve();
    const saved = await kit.rest('PATCH', pathOf(R.account, id), { fields: { token: TOKEN_TWO } });

    // Assert
    expect(saved.body).toMatchObject({ status: 'active', credentialsUnchecked: false });
  });

  it('holds no database transaction while the carrier is asked', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const held: unknown[] = [];
    fakeCarrier.onCheck = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      held.push(
        ...(await kit.sql(
          `SELECT query FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()
           AND xact_start < now() - interval '300 milliseconds'`,
        )),
      );
    };

    // Act
    const { id } = await kit.connect(connectBody());
    await kit.rest('PATCH', pathOf(R.account, id), { fields: { token: TOKEN_TWO } });

    // Assert
    expect(fakeCarrier.checked.at(-1)).toMatchObject({ accountId: id, credentials: { token: TOKEN_TWO } });
    expect(held).toEqual([]);
  });

  it('asks for the stored credentials again before they would go to another server', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());
    const checks = fakeCarrier.checked.length;

    // Act
    const moved = await kit.rest('PATCH', pathOf(R.account, id), {
      fields: { baseUrl: 'https://elsewhere.example.com' },
    });

    // Assert
    expect(moved).toMatchObject({ status: 400, body: { fields: [{ field: 'token', problem: 'required' }] } });
    expect(fakeCarrier.checked).toHaveLength(checks);
  });

  it('lets a merchant repair an account whose stored credentials can no longer be decrypted', async () => {
    // Arrange: one token does not open under the business's key any more
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());
    const path = pathOf(R.account, id);
    await kit.sql(`UPDATE tenant_secret SET tag = '\\x00112233445566778899aabbccddeeff' WHERE ref = $1`, [
      `${id}.token`,
    ]);

    // Act
    const renamed = await kit.rest('PATCH', path, { name: 'Still here', fields: { branch: 'west', token: '' } });
    const partial = await kit.rest('PATCH', path, { fields: { webhookSecret: TOKEN_TWO } });
    const calling = server.app.get(CarrierAccounts).forCall(await kit.scopeOf(fixtures.a), id);
    await expect(calling).rejects.toMatchObject({ code: C.FIELDS_INVALID });
    const repaired = await kit.rest('PATCH', path, { fields: { token: TOKEN_TWO } });

    // Assert
    expect(renamed).toMatchObject({ status: 200, body: { config: { branch: 'west' } } });
    expect(partial).toMatchObject({
      status: 400,
      body: { code: C.FIELDS_INVALID, fields: [{ field: 'token', problem: 'required' }] },
    });
    expect(repaired.status).toBe(200);
    expect(await reveal(id)).toBe(TOKEN_TWO);
  });

  it('is out of reach of the generic tenant secrets', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());

    // Act and assert: `carrier` is registered as internal; platform-secrets tests what that refuses
    const listed = await server.app.get(TenantSecretService).list(await kit.scopeOf(a));
    expect(listed.some((secret) => secret.ref === `${id}.token`)).toBe(true);
    const answer = await kit.rest('POST', '/admin-api', { query: '{ tenantSecrets { ref provider } }' });
    expect(answer.body).toEqual({ data: { tenantSecrets: [] } });
  });

  it('never repeats a submitted secret in an answer, a log line, a failed query or the activity log', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const recorder = new RecordingLogger();
    Logger.useLogger(recorder);
    const { logger } = server.app.get(TransactionalConnection).rawConnection;
    logger.logQueryError = (error, query, parameters) => {
      recorder.error(`${String(error)} ${query} ${JSON.stringify(parameters)}`);
    };
    const fields = { token: TOKEN_ONE, baseUrl: BASE_URL };

    // Act
    const { id } = await kit.connect(connectBody());
    const path = pathOf(R.account, id);
    fakeCarrier.onCheck = (account) => Promise.reject(new Error(`the carrier said ${JSON.stringify(account)}`));
    const answers = [
      await kit.rest('PATCH', path, { fields: { token: TOKEN_TWO } }),
      await kit.rest('POST', R.accounts, connectBody({ fields: { ...fields, nope: TOKEN_TWO } })),
      await kit.rest('POST', R.accounts, connectBody({ fields: { ...fields, baseUrl: TOKEN_TWO } })),
      await kit.rest('POST', R.accounts, connectBody({ fields: { ...fields, token: TOKEN_TWO.repeat(20) } })),
      await kit.rest('POST', R.accounts, connectBody({ fields: { ...fields, token: `${TOKEN_TWO}\ud800` } })),
      await kit.rest('POST', R.accounts, connectBody({ token: TOKEN_TWO })),
      await kit.rest('POST', R.accounts, `{"system":"ecotrack","fields":{"token":"${TOKEN_TWO}" oops}}`),
      await kit.rest('GET', path),
      await kit.rest('GET', R.accounts),
      await kit.rest('DELETE', path),
    ];

    // Assert: the controls first, so an empty recorder cannot pass
    expect(answers.map((answer) => answer.status)).toEqual([200, 400, 400, 422, 400, 422, 400, 200, 200, 204]);
    expect(recorder.lines.some((line) => line.includes('carriers.account.credentials_checked'))).toBe(true);
    const log = JSON.stringify(
      await kit.sql('SELECT * FROM activity_log WHERE "businessId" = $1 AND "entityId" = $2', [a.businessId, id]),
    );
    expect(log).toContain('delivery.carrier-account.deleted');
    for (const text of [...answers.map((answer) => answer.text), ...recorder.lines, log]) {
      for (const encoding of [TOKEN_ONE, TOKEN_TWO].flatMap(encodingsOf)) expect(text).not.toContain(encoding);
    }
  });
});
