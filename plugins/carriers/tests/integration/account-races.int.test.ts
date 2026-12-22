import { TenantSecretService } from '@cod/plugin-platform-secrets';
import { CARRIER_ACCOUNT_ERROR_CODES as C, CARRIER_ROUTES as R, type CarrierAccountDetails } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CarrierAccounts } from '../../index';
import { CarrierAccountRepository } from '../../infrastructure/carrier-account.repository';
import {
  BOOT_TIMEOUT_MS,
  carriersKit,
  carriersTestEnvironment,
  fakeCarrier,
  pathOf,
  TEST_TIMEOUT_MS,
} from './carriers-kit';
import { connectBody } from './endpoint-registry';

const BAD = 'https://bad.example.com';
const GOOD = 'https://api.example.dz';
const { server, adminClient } = carriersTestEnvironment(975);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

afterAll(async () => {
  await server.destroy();
});

/** An account pointing at a bad server with a token worth nothing. */
const badAccount = async (): Promise<CarrierAccountDetails> => {
  await kit.asOwner(fixtures.a);
  return kit.connect(connectBody({ fields: { token: 'junk', baseUrl: BAD } }));
};

const saveAt = async (id: string, baseUrl: string, token: string): Promise<void> => {
  const saved = await kit.rest('PATCH', pathOf(R.account, id), { fields: { baseUrl, token } });
  expect(saved.status).toBe(200);
};

/** Commits each of `competing` just before one more read of a stored credential, after the account row was read. */
function beforeReveals(...competing: (() => Promise<unknown>)[]): void {
  const secrets = server.app.get(TenantSecretService);
  const reveal = secrets.reveal.bind(secrets);
  vi.spyOn(secrets, 'reveal').mockImplementation(async (...asked) => {
    // Shifted before it runs, since the competing save reveals too.
    await competing.shift()?.();
    return reveal(...asked);
  });
}

const forCall = async (id: string) => server.app.get(CarrierAccounts).forCall(await kit.scopeOf(fixtures.a), id);

describe('CarrierAccounts.forCall racing a save', { timeout: TEST_TIMEOUT_MS }, () => {
  it('reads again rather than pair a new token with the old address', async () => {
    // Arrange
    const { id } = await badAccount();
    beforeReveals(() => saveAt(id, GOOD, 'real'));

    // Act
    const account = await forCall(id);

    // Assert
    expect(account).toMatchObject({ config: { baseUrl: GOOD }, credentials: { token: 'real' }, credentialsVersion: 1 });
  });

  it('notices an address changed there and back, by the version it answers', async () => {
    // Arrange
    const { id } = await badAccount();
    beforeReveals(async () => {
      await saveAt(id, GOOD, 'real');
      await saveAt(id, BAD, 'junk again');
    });

    // Act
    const account = await forCall(id);

    // Assert
    expect(account).toMatchObject({ credentials: { token: 'junk again' }, credentialsVersion: 2 });
  });

  it('gives up when the account changes under the second read too', async () => {
    // Arrange: the first save reveals once itself, before its own check with the carrier
    const { id } = await badAccount();
    const nothing = (): Promise<void> => Promise.resolve();
    beforeReveals(
      () => saveAt(id, GOOD, 'real'),
      nothing,
      () => saveAt(id, BAD, 'junk'),
    );

    // Act and assert
    await expect(forCall(id)).rejects.toMatchObject({ code: C.CHANGED });
  });

  it('answers null for an account deleted meanwhile', async () => {
    // Arrange
    const { id } = await badAccount();
    beforeReveals(() => kit.rest('DELETE', pathOf(R.account, id)));

    // Act and assert
    expect(await forCall(id)).toBeNull();
  });
});

describe('PATCH /delivery/carriers/:id racing another request', { timeout: TEST_TIMEOUT_MS }, () => {
  it('answers 409 and never sends the token saved meanwhile to the old address', async () => {
    // Arrange
    const { id } = await badAccount();
    beforeReveals(() => saveAt(id, GOOD, 'real'));

    // Act
    const edit = await kit.rest('PATCH', pathOf(R.account, id), { fields: { webhookSecret: 'hook' } });

    // Assert
    expect(edit).toMatchObject({ status: 409, body: { code: C.CHANGED } });
    const sentToBad = fakeCarrier.checked.filter((call) => call.accountId === id && call.config['baseUrl'] === BAD);
    expect(sentToBad.map((call) => call.credentials['token'])).toEqual(['junk']);
  });

  it('answers 404 when the account is deleted meanwhile', async () => {
    // Arrange
    const { id } = await badAccount();
    beforeReveals(() => kit.rest('DELETE', pathOf(R.account, id)));

    // Act
    const edit = await kit.rest('PATCH', pathOf(R.account, id), { fields: { webhookSecret: 'hook' } });

    // Assert
    expect(edit).toMatchObject({ status: 404, body: { code: C.NOT_FOUND } });
  });
});

describe('the save time an edit is compared by', { timeout: TEST_TIMEOUT_MS }, () => {
  it('moves on every write, two within one millisecond and one after the clock went back included', async () => {
    // Arrange
    const { id } = await badAccount();
    const scope = await kit.scopeOf(fixtures.a);
    const accounts = server.app.get(CarrierAccountRepository);
    const timeOf = async (): Promise<number> => (await accounts.find(scope, id))?.updatedAt.getTime() ?? 0;
    const times = [await timeOf()];
    vi.useFakeTimers({ toFake: ['Date'], now: times[0] });

    // Act: refund rates, the auth-failed mark and a plain edit, all at the same instant; then a row from the future
    for (const patch of [{ returnFeeHome: 200 }, { status: 'auth_failed' as const }, { name: 'Renamed' }]) {
      await accounts.update(scope, id, patch);
      times.push(await timeOf());
    }
    await kit.sql(`UPDATE carrier_account SET "updatedAt" = "updatedAt" + interval '1 hour' WHERE id = $1`, [id]);
    times.push(await timeOf());
    await accounts.update(scope, id, { name: 'Again' });
    times.push(await timeOf());

    // Assert
    expect(times).toEqual([...new Set(times)].sort((left, right) => left - right));
  });
});
