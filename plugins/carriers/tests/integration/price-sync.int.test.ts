import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  type CarrierAccountDetails,
  type CarrierAdapter,
  CarrierNoAnswerError,
  CARRIER_LIMITS,
  CARRIER_ROUTES as R,
} from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { ConfigService } from '@vendure/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PriceSyncService } from '../../application/price-sync.service';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from '../../index';
import { CarrierAccountDirectory } from '../../infrastructure/carrier-account-directory';
import { PRICE_SYNC_TASK_ID } from '../../infrastructure/price-sync.task';
import { FakeCarrier } from '../fixtures/fake-carrier';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody } from './endpoint-registry';

const SYSTEM = 'maystro';
const HOME = 777;

const { server, adminClient } = carriersTestEnvironment(946);
const asked: string[] = [];
const carrier = Object.assign(new FakeCarrier({ system: SYSTEM, capabilities: { prices: true } }), {
  syncPrices: ((account) => {
    asked.push(account.accountId);
    return Promise.resolve([{ provinceCode: '16', codeOns: null, home: HOME, desk: 444 }]);
  }) satisfies CarrierAdapter['syncPrices'],
});
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;
let service: PriceSyncService;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  server.app.get<CarrierAdapterRegistrar>(CARRIER_ADAPTER_REGISTRAR).register(carrier);
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
  service = server.app.get(PriceSyncService);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

beforeEach(async () => {
  asked.length = 0;
  carrier.onCheck = () => Promise.resolve();
  await kit.sql('UPDATE carrier_account SET "pricesDueAt" = NULL');
  await kit.sql('UPDATE delivery_fee_group SET "carrierId" = NULL');
});

/** A new account of `business`, whose owner stays signed in. */
const connect = async (business: BusinessFixture): Promise<CarrierAccountDetails> => {
  await kit.asOwner(business);
  return kit.connect(connectBody({ system: SYSTEM }));
};
/** Makes every fee group of the business name the account. */
const name = (business: BusinessFixture, accountId: string) =>
  kit.sql('UPDATE delivery_fee_group SET "carrierId" = $1 WHERE "businessId" = $2', [accountId, business.businessId]);
/** How many of the business's Alger rows hold the fake carrier's price. */
const priced = async ({ businessId }: BusinessFixture): Promise<number> =>
  (
    await kit.sql(
      `SELECT 1 FROM delivery_fee_rate WHERE "businessId" = $1 AND "provinceCode" = '16' AND "baseHome" = $2`,
      [businessId, HOME],
    )
  ).length;
const read = async (id: string): Promise<CarrierAccountDetails> =>
  (await kit.rest('GET', pathOf(R.account, id))).body as unknown as CarrierAccountDetails;

describe('the price sync of carrier accounts (P5.S4)', { timeout: TEST_TIMEOUT_MS }, () => {
  it("writes the prices into the groups of the account's own business only", async () => {
    // Arrange: a row of B names A's account, which no API allows
    const { a, b } = fixtures;
    const account = await connect(a);
    await name(a, account.id);
    await name(b, account.id);
    expect(account.priceSync).toEqual({ syncedAt: null, problem: null, pending: true });

    // Act
    const counts = await service.run();

    // Assert
    expect(counts).toEqual({ synced: 1, unsynced: 0, failed: 0 });
    expect(asked).toEqual([account.id]);
    expect(await priced(a)).toBe(a.stores.length);
    expect(await priced(b)).toBe(0);
    const after = await read(account.id);
    expect(after.priceSync).toEqual({ syncedAt: expect.any(String) as string, problem: null, pending: false });
    // Not a save: an edit begun before the sync is not refused.
    expect(after.updatedAt).toBe(account.updatedAt);
  });

  it('says that no fee group names the account, without asking for its prices', async () => {
    // Arrange
    const { id } = await connect(fixtures.a);

    // Act
    await service.run();

    // Assert
    expect(asked).toEqual([]);
    expect((await read(id)).priceSync).toEqual({ syncedAt: null, problem: 'unused', pending: false });
  });

  it('goes on with a sync under way before it begins another', async () => {
    // Arrange
    const begun = await connect(fixtures.a);
    const waiting = await connect(fixtures.a);
    await kit.sql(`UPDATE carrier_account SET "pricesDueAt" = now() - interval '1 hour' WHERE id = $1`, [waiting.id]);
    await kit.sql(`UPDATE carrier_account SET "pricesProblem" = 'rate_limited' WHERE id = $1`, [begun.id]);

    // Act
    const due = await server.app.get(CarrierAccountDirectory).pricesDue(new Date(), 10);

    // Assert
    expect(due.map(({ accountId }) => accountId)).toEqual([begun.id, waiting.id]);
  });

  it('drops the "not checked" mark once the carrier accepts the saved credentials', async () => {
    // Arrange
    carrier.onCheck = () => Promise.reject(new CarrierNoAnswerError());
    const { id } = await connect(fixtures.a);
    await service.run();
    expect(await read(id)).toMatchObject({ credentialsUnchecked: true, priceSync: { problem: 'unavailable' } });

    // Act
    carrier.onCheck = () => Promise.resolve();
    const answer = await kit.rest('POST', pathOf(R.priceSync, id));
    await service.run();

    // Assert
    expect(answer).toMatchObject({ status: 202, body: { id, priceSync: { problem: null, pending: true } } });
    expect(await read(id)).toMatchObject({ credentialsUnchecked: false, priceSync: { problem: 'unused' } });
  });

  it("answers B not found for a sync of A's account, and leaves it as it was", async () => {
    // Arrange
    const { id } = await connect(fixtures.a);
    await service.run();
    const before = await read(id);

    // Act
    await kit.asOwner(fixtures.b);
    const refused = await kit.rest('POST', pathOf(R.priceSync, id));

    // Assert
    expect(refused).toMatchObject({ status: 404, body: { code: C.NOT_FOUND } });
    await kit.asOwner(fixtures.a);
    expect(await read(id)).toEqual(before);
  });

  it('takes only so many requests for one account, and counts no other account or business', async () => {
    const { id } = await connect(fixtures.a);
    const { id: second } = await connect(fixtures.a);
    const ask = async (accountId: string) => (await kit.rest('POST', pathOf(R.priceSync, accountId))).status;

    const answers = [];
    for (let time = 0; time <= CARRIER_LIMITS.priceSyncs.capacity; time += 1) answers.push(await ask(id));

    expect(answers).toEqual([...Array<number>(CARRIER_LIMITS.priceSyncs.capacity).fill(202), 429]);
    expect(await ask(second)).toBe(202);
    await kit.asOwner(fixtures.b);
    expect(await ask(id)).toBe(404);
  });

  it('refuses to sync the prices of a carrier that gives none', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody());

    // Act
    const refused = await kit.rest('POST', pathOf(R.priceSync, id));

    // Assert
    expect(refused).toMatchObject({ status: 422, body: { code: C.SYSTEM_UNAVAILABLE } });
  });

  it('runs every minute as one scheduled task', () => {
    const { tasks } = server.app.get(ConfigService).schedulerOptions;

    expect(tasks.filter((task) => task.id === PRICE_SYNC_TASK_ID)).toHaveLength(1);
  });

  it('passes over a deleted account and a suspended business', async () => {
    // Arrange
    const { a, b } = fixtures;
    const deleted = await connect(a);
    await kit.rest('DELETE', pathOf(R.account, deleted.id));
    await name(a, deleted.id);
    const suspended = await connect(b);
    await name(b, suspended.id);
    await kit.sql(`UPDATE business SET status = 'suspended' WHERE id = $1`, [b.businessId]);

    // Act
    const counts = await service.run();
    await kit.sql(`UPDATE business SET status = 'active' WHERE id = $1`, [b.businessId]);

    // Assert
    expect(counts).toEqual({ synced: 0, unsynced: 0, failed: 0 });
    expect(asked).toEqual([]);
  });
});
