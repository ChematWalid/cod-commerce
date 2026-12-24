import { asOperationContext as asDeliveryContext } from '@cod/plugin-delivery-pricing';
import { asOperationContext } from '@cod/plugin-tenancy';
import {
  type CarrierAdapter,
  type CarrierRate,
  CARRIER_ROUTES as R,
  toBusinessId,
  toSnowflake,
  toStoreId,
} from '@cod/shared';
import {
  type BusinessFixture,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import { Channel, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RegisteredCarrierPrices } from '../../infrastructure/carrier-price-sync.adapter';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { connectOnlyAdapter } from '../../infrastructure/adapter-kit/connect-only.adapter';
import { StoreCarrierCheck } from '../../infrastructure/store-carrier.check';
import {
  BOOT_TIMEOUT_MS,
  carriersKit,
  carriersTestEnvironment,
  fakeCarrier,
  pathOf,
  TEST_TIMEOUT_MS,
  untilOneWaits,
} from './carriers-kit';
import { connectBody } from './endpoint-registry';

const REFUSED = 'tenancy.store-reference-not-found';
const UPDATE_STORE = `mutation ($id: String!, $input: UpdateStoreInput!) {
  updateStore(id: $id, input: $input) { defaultCarrierId }
}`;
const { server, adminClient } = carriersTestEnvironment(944);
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

const connection = () => server.app.get(TransactionalConnection);
const scopeOf = (business: BusinessFixture, store: StoreFixture) => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});
/** Saves the store's default as the signed-in owner; the refusal's code, or undefined when it was accepted. */
const setDefault = async (store: StoreFixture, defaultCarrierId: string | null): Promise<string | undefined> => {
  const body = { query: UPDATE_STORE, variables: { id: store.id, input: { defaultCarrierId } } };
  const { errors } = (await kit.rest('POST', '/admin-api', body)).body as {
    errors?: readonly { readonly extensions: { readonly code: string } }[];
  };
  return errors?.[0]?.extensions.code;
};
const defaultOf = async (store: StoreFixture) =>
  (await kit.sql('SELECT "defaultCarrierId" FROM store WHERE id = $1', [store.id]))[0]?.['defaultCarrierId'];
/** An account of `business`, whose owner stays signed in. */
const anAccount = async (business: BusinessFixture): Promise<string> => {
  await kit.asOwner(business);
  return (await kit.connect(connectBody())).id;
};

describe("a store's default carrier (D5105, M13)", { timeout: TEST_TIMEOUT_MS }, () => {
  it("accepts a live account of the business and refuses B's, a deleted and an unknown one alike", async () => {
    // Arrange
    const { a, b } = fixtures;
    const ofB = await anAccount(b);
    const deleted = await anAccount(a);
    await kit.rest('DELETE', pathOf(R.account, deleted));
    const own = await anAccount(a);

    // Act
    const accepted = await setDefault(a.stores[0], own);
    const refusals = [];
    for (const id of [ofB, deleted, '9007199254740993']) refusals.push(await setDefault(a.stores[0], id));

    // Assert
    expect([accepted, ...refusals]).toEqual([undefined, REFUSED, REFUSED, REFUSED]);
    expect(await defaultOf(a.stores[0])).toBe(own);
  });

  it('refuses an account no parcel can be sent with yet', async () => {
    // Arrange
    const { a } = fixtures;
    server.app.get(CarrierAdapterRegistry).register(connectOnlyAdapter('noest', []));
    const id = await anAccount(a);
    await kit.sql('UPDATE carrier_account SET system = $2 WHERE id = $1', [id, 'noest']);

    // Act and assert
    expect(await setDefault(a.stores[0], id)).toBe(REFUSED);
  });

  it('is cleared by a delete that had to wait for the save that set it', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[1];
    const id = await anAccount(a);
    const { ctx } = await kit.scopeOf(a);
    let deleting: ReturnType<typeof kit.rest> | undefined;

    // Act: the save checks the account, the delete starts, then the save writes and commits
    const passed = await connection().withTransaction(ctx, async (tx) => {
      const found = await server.app
        .get(StoreCarrierCheck)
        .exists(asOperationContext(tx), scopeOf(a, store), toSnowflake(id));
      deleting = kit.rest('DELETE', pathOf(R.account, id));
      await untilOneWaits(kit);
      await connection()
        .getRepository(tx, Channel)
        .query('UPDATE store SET "defaultCarrierId" = $2 WHERE id = $1', [store.id, id]);
      return found;
    });

    // Assert
    expect(passed).toBe(true);
    expect(await deleting).toMatchObject({ status: 204 });
    expect(await defaultOf(store)).toBeNull();
  });

  it('refuses the account a delete already holds, once the delete commits', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[1];
    const id = await anAccount(a);
    const runner = connection().rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query('SELECT 1 FROM carrier_account WHERE id = $1 FOR UPDATE', [id]);
    await runner.query('UPDATE carrier_account SET "deletedAt" = now() WHERE id = $1', [id]);

    // Act
    const saving = setDefault(store, id);
    await untilOneWaits(kit);
    await runner.commitTransaction();
    await runner.release();

    // Assert
    expect(await saving).toBe(REFUSED);
    expect(await defaultOf(store)).toBeNull();
  });
});

describe('the carrier prices of a fee group (D5116)', { timeout: TEST_TIMEOUT_MS }, () => {
  it("asks the carrier of the business's own live account only, with its credentials", async () => {
    // Arrange
    const { a, b } = fixtures;
    const rates: readonly CarrierRate[] = [{ provinceCode: '16', codeOns: null, home: 700, desk: 450 }];
    const syncPrices = vi.fn<NonNullable<CarrierAdapter['syncPrices']>>(() => Promise.resolve(rates));
    Object.assign(fakeCarrier, { syncPrices });
    const deleted = await anAccount(a);
    await kit.rest('DELETE', pathOf(R.account, deleted));
    const own = await anAccount(a);
    const ratesOf = async (business: BusinessFixture, id: string) => {
      const { ctx } = await kit.scopeOf(business);
      const scope = scopeOf(business, business.stores[0]);
      return server.app.get(RegisteredCarrierPrices).ratesFor(asDeliveryContext(ctx), scope, toSnowflake(id));
    };

    // Act
    const answers = [await ratesOf(a, own), await ratesOf(b, own), await ratesOf(a, deleted)];

    // Assert
    expect(answers).toEqual([rates, null, null]);
    expect(syncPrices.mock.calls.map(([account]) => account.accountId)).toEqual([own]);
  });
});
