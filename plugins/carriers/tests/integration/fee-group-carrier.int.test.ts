import { asOperationContext, ShippingQuoteService } from '@cod/plugin-delivery-pricing';
import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  CARRIER_ROUTES as R,
  DELIVERY_PRICING_ERROR_CODES,
  toBusinessId,
  toSnowflake,
  toStoreId,
  WILAYA_CODES,
} from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ProductService, RequestContextService, TransactionalConnection } from '@vendure/core';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from '../../index';
import { FakeCarrier } from '../fixtures/fake-carrier';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody } from './endpoint-registry';

const FIELDS = 'id name carrierId rates { provinceCode homePrice deskPrice }';
const GROUP = `query ($id: String!) { deliveryFeeGroup(id: $id) { ${FIELDS} } }`;
const CREATE_GROUP = `mutation ($input: DeliveryFeeGroupInput!) { createDeliveryFeeGroup(input: $input) { ${FIELDS} } }`;
const UPDATE_GROUP = `mutation ($id: String!, $input: DeliveryFeeGroupInput!) {
  updateDeliveryFeeGroup(id: $id, input: $input) { ${FIELDS} }
}`;

interface GroupResult {
  readonly id: string;
  readonly carrierId: string | null;
}

const UNKNOWN_ID = '9007199254740993';
/** A system whose carrier bills one kilogram per 5 000 cm³. */
const VOLUMETRIC_SYSTEM = 'maystro';
const { server, adminClient } = carriersTestEnvironment(945);
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  server.app
    .get<CarrierAdapterRegistrar>(CARRIER_ADAPTER_REGISTRAR)
    .register(
      new FakeCarrier({ system: VOLUMETRIC_SYSTEM, capabilities: { volumetric: true, volumetricCm3PerKg: 5000 } }),
    );
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const send = (query: string, variables: object) => kit.rest('POST', '/admin-api', { query, variables });
/** The group one of the operations answered as the signed-in owner; a refusal fails the test. */
const groupOf = async (query: string, variables: object): Promise<GroupResult> => {
  const { body, text } = await send(query, variables);
  const [group] = Object.values((body['data'] ?? {}) as Record<string, GroupResult | null>);
  if (group === undefined || group === null) throw new Error(text);
  return group;
};
const inputWith = (carrierId: string | null, name = 'Standard') => ({
  name,
  carrierId,
  chargeOverweight: false,
  overweightAllowanceKg: 5,
  overweightRate: 50,
  rates: WILAYA_CODES.map((provinceCode) => ({
    provinceCode,
    homePrice: 600,
    deskPrice: 400,
    deliveryEnabled: true,
    deskEnabled: true,
  })),
});
/** An account of `business`, whose owner stays signed in. */
const anAccount = async (business: BusinessFixture): Promise<string> => {
  await kit.asOwner(business);
  return (await kit.connect(connectBody())).id;
};
const remove = (id: string) => kit.rest('DELETE', pathOf(R.account, id));

describe("a fee group's carrier (issue 622)", { timeout: TEST_TIMEOUT_MS }, () => {
  it("accepts the business's own account, on a new group and on an edit", async () => {
    // Arrange
    const own = await anAccount(fixtures.a);
    const plain = await groupOf(CREATE_GROUP, { input: inputWith(null) });

    // Act
    const created = await groupOf(CREATE_GROUP, { input: inputWith(own) });
    await groupOf(UPDATE_GROUP, { id: plain.id, input: inputWith(own) });

    // Assert
    expect(created.carrierId).toBe(own);
    expect((await groupOf(GROUP, { id: plain.id })).carrierId).toBe(own);
  });

  it("answers B's, a deleted and an unknown account alike, on a create and on an edit, and changes nothing", async () => {
    // Arrange
    const ofB = await anAccount(fixtures.b);
    const deleted = await anAccount(fixtures.a);
    await remove(deleted);
    const group = await groupOf(CREATE_GROUP, { input: inputWith(null) });
    const refused = [ofB, deleted, UNKNOWN_ID];

    // Act
    const creates = [];
    const edits = [];
    for (const id of refused) {
      creates.push((await send(CREATE_GROUP, { input: inputWith(id, 'Smuggled') })).text);
      edits.push((await send(UPDATE_GROUP, { id: group.id, input: inputWith(id, 'Smuggled') })).text);
    }

    // Assert
    expect(creates[0]).toContain(DELIVERY_PRICING_ERROR_CODES.CARRIER_NOT_FOUND);
    expect(edits[0]).toContain(DELIVERY_PRICING_ERROR_CODES.CARRIER_NOT_FOUND);
    expect([new Set(creates).size, new Set(edits).size]).toEqual([1, 1]);
    expect(await groupOf(GROUP, { id: group.id })).toEqual(group);
    expect(await kit.sql(`SELECT 1 FROM delivery_fee_group WHERE name = 'Smuggled'`)).toEqual([]);
  });

  it('refuses to delete an account a group names, until no group does', async () => {
    // Arrange
    const id = await anAccount(fixtures.a);
    const group = await groupOf(CREATE_GROUP, { input: inputWith(id) });

    // Act
    const refused = await remove(id);
    const kept = await kit.rest('GET', pathOf(R.account, id));
    await groupOf(UPDATE_GROUP, { id: group.id, input: inputWith(null) });
    const deleted = await remove(id);

    // Assert
    expect(refused).toMatchObject({ status: 409, body: { code: C.BUSY } });
    expect(kept.body).toMatchObject({ id, credentials: { token: { isSet: true } } });
    expect(deleted.status).toBe(204);
  });

  it("deletes B's account although a row of A names it", async () => {
    // Arrange: no API lets A name it
    const ofB = await anAccount(fixtures.b);
    await kit.sql('UPDATE delivery_fee_group SET "carrierId" = $1 WHERE "businessId" = $2', [
      ofB,
      fixtures.a.businessId,
    ]);

    // Act and assert
    expect((await remove(ofB)).status).toBe(204);
  });

  it('still saves a group whose own account was deleted before groups were guarded', async () => {
    // Arrange
    const id = await anAccount(fixtures.a);
    const group = await groupOf(CREATE_GROUP, { input: inputWith(id) });
    await kit.sql('UPDATE carrier_account SET "deletedAt" = now() WHERE id = $1', [id]);

    // Act
    const saved = await groupOf(UPDATE_GROUP, { id: group.id, input: inputWith(id, 'Renamed') });

    // Assert
    expect(saved).toMatchObject({ name: 'Renamed', carrierId: id });
  });

  it('makes a delete started during a save wait for that save, then refuses it', async () => {
    // Arrange: another session holds the group's rates, so the save stops after it has checked the account
    const id = await anAccount(fixtures.a);
    const group = await groupOf(CREATE_GROUP, { input: inputWith(null) });
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query('SELECT 1 FROM delivery_fee_rate WHERE "groupId" = $1 FOR UPDATE', [group.id]);
    const untilWaiting = (sessions: number) =>
      vi.waitFor(
        async () => {
          const waiting = await kit.sql(
            `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(waiting).toHaveLength(sessions);
        },
        { timeout: 10_000 },
      );

    // Act
    const saving = groupOf(UPDATE_GROUP, { id: group.id, input: inputWith(id) });
    await untilWaiting(1);
    const deleting = remove(id);
    await untilWaiting(2);
    await runner.commitTransaction();
    await runner.release();

    // Assert
    expect((await saving).carrierId).toBe(id);
    expect(await deleting).toMatchObject({ status: 409, body: { code: C.BUSY } });
  });
});

/** The first store's quote for one weightless product of 40 × 30 × 25 cm, on a group that charges overweight. */
const bulkyQuoteOf = async (business: BusinessFixture, carrierId: string) => {
  const [store] = business.stores;
  await kit.asOwner(business);
  const { id: groupId } = await groupOf(CREATE_GROUP, { input: { ...inputWith(null), chargeOverweight: true } });
  // By hand: no API lets a business name another's account.
  await kit.sql('UPDATE delivery_fee_group SET "carrierId" = $1 WHERE id = $2', [carrierId, groupId]);
  await kit.sql('UPDATE "store" SET "defaultDeliveryFeeGroupId" = $1 WHERE id = $2', [groupId, store.id]);
  const ctx = await server.app
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: store.channelToken });
  const { id } = await server.app.get(ProductService).create(ctx, {
    enabled: true,
    translations: [
      { languageCode: ctx.channel.defaultLanguageCode, name: 'Bulky', slug: `bulky-${groupId}`, description: '' },
    ],
    customFields: { width: 40, height: 30, length: 25 },
  });
  return server.app
    .get(ShippingQuoteService)
    .quote(
      asOperationContext(ctx),
      { businessId: toBusinessId(business.businessId), storeId: toStoreId(toSnowflake(store.id)) },
      { provinceCode: '16', stopdesk: false, items: [{ productId: String(id), quantity: 1 }] },
    );
};

describe('the volumetric weight a carrier bills', { timeout: TEST_TIMEOUT_MS }, () => {
  it("counts in the fee of the account's own business, and never through another's account", async () => {
    // Arrange: 30 000 cm³ is 6 kg, 4 over the account's allowance
    await kit.asOwner(fixtures.a);
    const { id } = await kit.connect(connectBody({ system: VOLUMETRIC_SYSTEM, volumetricAllowance: 2 }));

    // Act
    const ofA = await bulkyQuoteOf(fixtures.a, id);
    const ofB = await bulkyQuoteOf(fixtures.b, id);

    // Assert
    expect(ofA).toMatchObject({ resolved: true, baseFee: 600, overweightFee: 200, totalFee: 800 });
    expect(ofB).toMatchObject({ resolved: true, baseFee: 600, overweightFee: 0, totalFee: 600 });
  });
});
