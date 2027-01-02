import { TenantSecretService } from '@cod/plugin-platform-secrets';
import { CARRIER_ACCOUNT_ERROR_CODES as C, CARRIER_ROUTES as R } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CarrierAccounts } from '../../index';
import { FAKE_SYSTEM } from '../fixtures/fake-carrier';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody, TOKEN_ONE } from './endpoint-registry';
import { insertParcel, type ParcelDraft } from './parcel-seed';

const { server, adminClient } = carriersTestEnvironment(973);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;
let orders = 0;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const accounts = (): CarrierAccounts => server.app.get(CarrierAccounts);

/** A parcel being dispatched with `carrierAccountId`. */
const parcelOf = (business: BusinessFixture, carrierAccountId: string): ParcelDraft => {
  orders += 1;
  return {
    storeId: business.stores[0].id,
    codOrderId: String(orders),
    orderId: '31',
    carrierAccountId,
    batchId: '9',
    reference: `ref-${String(orders)}`,
  };
};

const defaultsOf = async (business: BusinessFixture): Promise<unknown[]> =>
  (
    await kit.sql('SELECT "defaultCarrierId" FROM store WHERE "businessId" = $1 ORDER BY id', [business.businessId])
  ).map((row) => row['defaultCarrierId']);

describe('DELETE /delivery/carriers/:id (D5105, M13)', { timeout: TEST_TIMEOUT_MS }, () => {
  it("removes the secrets and the business's store defaults with the account, and keeps the row", async () => {
    // Arrange: the other store of A and one of B default to other ids
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const kept = await kit.connect(connectBody());
    await kit.sql('UPDATE store SET "defaultCarrierId" = $2 WHERE id = $1', [a.stores[0].id, id]);
    await kit.sql('UPDATE store SET "defaultCarrierId" = $2 WHERE id = $1', [a.stores[1].id, kept.id]);
    await kit.sql('UPDATE store SET "defaultCarrierId" = $2 WHERE id = $1', [b.stores[0].id, id]);

    // Act
    const deleted = await kit.rest('DELETE', pathOf(R.account, id));

    // Assert
    expect(deleted).toMatchObject({ status: 204, text: '' });
    expect((await kit.rest('GET', pathOf(R.account, id))).status).toBe(404);
    expect(await defaultsOf(a)).toEqual([null, kept.id]);
    expect(await defaultsOf(b)).toEqual([id, null]);
    const refs = (await server.app.get(TenantSecretService).list(await kit.scopeOf(a))).map((secret) => secret.ref);
    expect(refs).toContain(`${kept.id}.token`);
    expect(refs).not.toContain(`${id}.token`);
    expect(await kit.sql('SELECT name FROM carrier_account WHERE id = $1 AND "deletedAt" IS NOT NULL', [id])).toEqual([
      { name: 'Main account' },
    ]);
  });

  it('answers 409 and changes nothing while a parcel is dispatching, and deletes once it is not', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const parcel = await insertParcel(server.app, await kit.scopeOf(a), parcelOf(a, id));

    // Act
    const busy = await kit.rest('DELETE', pathOf(R.account, id));
    const still = await kit.rest('GET', pathOf(R.account, id));
    await kit.sql(`UPDATE parcel SET state = 'failed' WHERE id = $1`, [parcel]);
    const deleted = await kit.rest('DELETE', pathOf(R.account, id));

    // Assert
    expect(busy).toMatchObject({ status: 409, body: { code: C.BUSY } });
    expect(still.body).toMatchObject({ credentials: { token: { isSet: true } } });
    expect(deleted.status).toBe(204);
  });

  it('answers 409 with the number of parcels on the road, in both languages, until each one ended', async () => {
    // Arrange: two on the road, one of each kind that no longer is, and one of another account and of another business
    const { a, b } = fixtures;
    const plant = async (business: BusinessFixture, account: string, trackingStatus: string): Promise<string> => {
      const id = await insertParcel(server.app, await kit.scopeOf(business), parcelOf(business, account));
      await kit.sql(`UPDATE parcel SET state = 'dispatched', "trackingStatus" = $2 WHERE id = $1`, [
        id,
        trackingStatus,
      ]);
      return id;
    };
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const other = await kit.connect(connectBody());
    const moving = [await plant(a, id, 'to-desk'), await plant(a, id, 'returning')];
    for (const ended of ['delivered', 'returned']) await plant(a, id, ended);
    const gone = await plant(a, id, 'to-desk');
    await kit.sql('UPDATE parcel SET "carrierDeletedAt" = now() WHERE id = $1', [gone]);
    await plant(a, other.id, 'to-desk');
    await plant(b, id, 'to-desk');

    // Act
    const english = await kit.rest('DELETE', pathOf(R.account, id));
    const arabic = await kit.rest('DELETE', `${pathOf(R.account, id)}?languageCode=ar`);
    const still = await kit.rest('GET', pathOf(R.account, id));
    await kit.sql(`UPDATE parcel SET "trackingStatus" = 'delivered' WHERE id = ANY($1)`, [moving]);
    const deleted = await kit.rest('DELETE', pathOf(R.account, id));

    // Assert
    expect(english).toMatchObject({ status: 409, body: { code: C.HAS_PARCELS, parcels: 2 } });
    expect(english.body['message']).toContain('2 parcels sent with this account are');
    expect(arabic.body['parcels']).toBe(2);
    expect(arabic.body['message']).toContain('طردان');
    expect(still.body).toMatchObject({ credentials: { token: { isSet: true } } });
    expect(deleted.status).toBe(204);
  });

  it('deletes a private courier with a parcel on the road, since staff move its parcels by hand', async () => {
    // Arrange
    const { a } = fixtures;
    const member = String((await kit.member(a, ['orders.view'])).administratorId);
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody({ system: 'private-courier', fields: { member } }));
    const parcel = await insertParcel(server.app, await kit.scopeOf(a), parcelOf(a, id));
    await kit.sql(`UPDATE parcel SET state = 'dispatched', "trackingStatus" = 'in-transit' WHERE id = $1`, [parcel]);

    // Act
    const deleted = await kit.rest('DELETE', pathOf(R.account, id));

    // Assert
    expect(deleted.status).toBe(204);
  });

  it('waits for a dispatch that shares the account row, then sees its parcel', async () => {
    // Arrange: a dispatch holds FOR SHARE and has written a parcel it has not committed
    const { a } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody());
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query('SELECT 1 FROM carrier_account WHERE id = $1 FOR SHARE', [id]);
    await runner.query(
      `INSERT INTO parcel ("id", "businessId", "storeId", "codOrderId", "orderId", "carrierAccountId", "batchId",
         "reference", "state", "openingAllowed", "createdAt", "stateAt")
       VALUES (77001, $1, $2, 77001, 31, $3, 9, 'ref-race', 'dispatching', true, now(), now())`,
      [a.businessId, a.stores[0].id, id],
    );

    // Act
    const deleting = kit.rest('DELETE', pathOf(R.account, id));
    await vi.waitFor(
      async () => {
        const waiting = await kit.sql(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(waiting).toHaveLength(1);
      },
      { timeout: 10_000 },
    );
    await runner.commitTransaction();
    await runner.release();

    // Assert
    expect(await deleting).toMatchObject({ status: 409, body: { code: C.BUSY } });
  });
});

describe('CarrierAccounts, for the other delivery plugins (M8)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('finds an account by its webhook key across businesses, by ids only, and never a deleted one', async () => {
    // Arrange
    const { b } = fixtures;
    await kit.asOwner(b);
    const { id, webhookKey } = await kit.connect(connectBody());
    const key = webhookKey ?? '';

    // Act
    const found = await accounts().byWebhookKey(FAKE_SYSTEM, key);
    const otherSystem = await accounts().byWebhookKey('noest', key);
    const unknown = await accounts().byWebhookKey(FAKE_SYSTEM, 'nope');
    await kit.rest('DELETE', pathOf(R.account, id));

    // Assert
    expect(found).toEqual({ accountId: id, businessId: b.businessId });
    expect([otherSystem, unknown, await accounts().byWebhookKey(FAKE_SYSTEM, key)]).toEqual([null, null, null]);
  });

  it.each([undefined, null, '', 'nope', '0'.repeat(31), 'A'.repeat(32), ['0'.repeat(32)]])(
    'finds no account for the malformed webhook key %j',
    async (key) => {
      // Arrange
      await kit.asOwner(fixtures.b);
      await kit.connect(connectBody());

      // Act and assert
      expect(await accounts().byWebhookKey(FAKE_SYSTEM, key as string)).toBeNull();
    },
  );

  it('reveals the credentials for a call within the scope only', async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const { id } = await kit.connect(connectBody({ autoValidate: true }));

    // Act
    const own = await accounts().forCall(await kit.scopeOf(a), id);
    const foreign = await accounts().forCall(await kit.scopeOf(b), id);

    // Assert
    expect(own).toEqual({
      accountId: id,
      system: FAKE_SYSTEM,
      autoValidate: true,
      loginStamp: expect.any(String) as string,
      credentials: { token: TOKEN_ONE },
      config: { baseUrl: 'https://api.example.dz' },
      status: 'active',
      credentialsVersion: 0,
      silence: { silentSince: null, unansweredAt: null },
    });
    expect(foreign).toBeNull();
  });

  it('pages through the active accounts of polling systems and active businesses, in id order', async () => {
    // Arrange: a refused account waits for new credentials, so nothing polls it
    const { a, b } = fixtures;
    await kit.asOwner(a);
    const first = await kit.connect(connectBody());
    const refused = await kit.connect(connectBody());
    await kit.sql(`UPDATE carrier_account SET status = 'auth_failed' WHERE id = $1`, [refused.id]);
    await kit.asOwner(b);
    const last = await kit.connect(connectBody());
    const { a: suspended } = await createTwoBusinesses(adminClient);
    await kit.asOwner(suspended);
    await kit.connect(connectBody());
    await kit.sql(`UPDATE business SET status = 'suspended' WHERE id = $1`, [suspended.businessId]);

    // Act
    const page = await accounts().pollable(String(BigInt(first.id) - 1n), 1);
    const rest = await accounts().pollable(first.id, 10);

    // Assert
    const { system } = connectBody();
    expect(page).toEqual([{ accountId: first.id, businessId: a.businessId, system }]);
    expect(rest).toEqual([{ accountId: last.id, businessId: b.businessId, system }]);
  });
});
