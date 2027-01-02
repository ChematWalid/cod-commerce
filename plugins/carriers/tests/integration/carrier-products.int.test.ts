import { CARRIER_ROUTES } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CarrierAdapterKit } from '../../index';
import { CarrierAccounts } from '../../infrastructure/carrier-accounts';
import { CarrierProductRepository } from '../../infrastructure/carrier-product.repository';
import { BOOT_TIMEOUT_MS, carriersKit, carriersTestEnvironment, pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { connectBody, TOKEN_TWO } from './endpoint-registry';

const { server, adminClient } = carriersTestEnvironment(1007);
const VARIANT = '41';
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

/** What an adapter gets: the ids by store and account. */
const products = () => server.app.get(CarrierAdapterKit).products;

const loginStampNow = async (business: BusinessFixture, accountId: string) =>
  (await server.app.get(CarrierAccounts).forCall(await kit.scopeOf(business), accountId))?.loginStamp;

/** A new account of the business, named by its first store as an adapter names it. */
const ownerOf = async (business: BusinessFixture) => {
  await kit.asOwner(business);
  const accountId = (await kit.connect(connectBody())).id;
  return { storeId: business.stores[0].id, accountId, loginStamp: await loginStampNow(business, accountId) };
};

const rowsOf = (accountId: string) =>
  kit.sql('SELECT "businessId", "carrierProductId" FROM carrier_product WHERE "carrierAccountId" = $1', [accountId]);

describe('the products of a carrier account (P5.S6)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('keeps one id per variant and account, and each of two businesses sees its own only', async () => {
    // Arrange
    const [first, second] = [await ownerOf(fixtures.a), await ownerOf(fixtures.a)];
    const other = await ownerOf(fixtures.b);

    // Act
    await products().save(first, VARIANT, 'product-a1');
    await products().save(second, VARIANT, 'product-a2');
    await products().save(other, VARIANT, 'product-b');

    // Assert
    const seen = [];
    for (const owner of [first, second, other]) seen.push(await products().idsOf(owner, [VARIANT, '42']));
    expect(seen).toEqual(['product-a1', 'product-a2', 'product-b'].map((id) => new Map([[VARIANT, id]])));
    expect(await rowsOf(other.accountId)).toEqual([
      { businessId: fixtures.b.businessId, carrierProductId: 'product-b' },
    ]);
  });

  it("neither reads nor writes another business's account, whichever of the two is named", async () => {
    // Arrange
    const ofA = await ownerOf(fixtures.a);
    const ofB = await ownerOf(fixtures.b);
    await products().save(ofA, VARIANT, 'product-a');
    const crossed = { ...ofA, storeId: ofB.storeId };

    // Act
    const read = await products().idsOf(crossed, [VARIANT]);
    const written = await products().save(crossed, '43', 'product-b');
    await server.app.get(CarrierProductRepository).removeAll(await kit.scopeOf(fixtures.b), ofA.accountId);

    // Assert
    expect([read, written]).toEqual([null, null]);
    expect(await rowsOf(ofA.accountId)).toEqual([{ businessId: fixtures.a.businessId, carrierProductId: 'product-a' }]);
  });

  it('keeps the first of two ids saved at once, and answers it to both', async () => {
    // Arrange
    const owner = await ownerOf(fixtures.a);

    // Act
    const stored = await Promise.all(['one', 'two', 'three'].map((id) => products().save(owner, VARIANT, id)));

    // Assert
    const rows = await rowsOf(owner.accountId);
    expect(rows).toHaveLength(1);
    expect(new Set(stored)).toEqual(new Set([rows[0]?.['carrierProductId']]));
  });

  it.each([
    ['another token', { token: TOKEN_TWO }],
    ['another address', { baseUrl: 'https://other.example.dz' }],
  ])('does not keep the id of a product made before the account got %s (issue 692)', async (_change, fields) => {
    const maker = await ownerOf(fixtures.a);
    const ofB = await ownerOf(fixtures.b);
    await products().save(ofB, VARIANT, 'product-b');
    await kit.asOwner(fixtures.a);

    const edit = await kit.rest('PATCH', pathOf(CARRIER_ROUTES.account, maker.accountId), { fields });
    const used = await products().save(maker, VARIANT, 'product-of-the-old-login');

    expect(edit.status).toBe(200);
    expect(used).toBe('product-of-the-old-login');
    expect(await rowsOf(maker.accountId)).toEqual([]);
    expect(await rowsOf(ofB.accountId)).toHaveLength(1);

    const loginStamp = await loginStampNow(fixtures.a, maker.accountId);
    expect(await products().save({ ...maker, loginStamp }, VARIANT, 'product-of-the-new-login')).toBe(
      'product-of-the-new-login',
    );
  });

  it('waits for a login that is being saved, and then does not keep the id of the old one', async () => {
    const maker = await ownerOf(fixtures.a);
    const saving = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await saving.startTransaction();
    await saving.query('UPDATE carrier_account SET "credentialsVersion" = "credentialsVersion" + 1 WHERE id = $1', [
      maker.accountId,
    ]);

    const keeping = products().save(maker, VARIANT, 'product-of-the-old-login');
    const waiting = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    await vi
      .waitFor(
        async () => {
          expect(await kit.sql(waiting)).toHaveLength(1);
        },
        { timeout: 10_000 },
      )
      .finally(() => saving.commitTransaction());
    await saving.release();
    await keeping;

    expect(await rowsOf(maker.accountId)).toEqual([]);
  });

  it('forgets the ids of a deleted account only', async () => {
    // Arrange
    const [deleted, kept] = [await ownerOf(fixtures.a), await ownerOf(fixtures.a)];
    for (const owner of [deleted, kept]) await products().save(owner, VARIANT, 'product');

    // Act
    const answer = await kit.rest('DELETE', pathOf(CARRIER_ROUTES.account, deleted.accountId));

    // Assert
    expect(answer.status).toBe(204);
    expect(await rowsOf(deleted.accountId)).toEqual([]);
    expect(await rowsOf(kept.accountId)).toHaveLength(1);
    expect(await products().idsOf(deleted, [VARIANT])).toBeNull();
  });
});
