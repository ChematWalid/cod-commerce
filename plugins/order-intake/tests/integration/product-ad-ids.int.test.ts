import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProductAdIdsReader } from '../../infrastructure/product-ad-ids.reader';
import { projectionKit } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 983;
const PRODUCT = '3';
const MANY = 10;

describe("the ads that brought a product's orders", () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-product-ad-ids');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;

  const orderFrom = async (business: BusinessFixture, attribution: object | null, at: string): Promise<string> => {
    const { id } = await kit.seedOrder(business, business.stores[0], { at });
    await kit.sql('UPDATE cod_order SET attribution = $2 WHERE id = $1', [id, JSON.stringify(attribution)]);
    return id;
  };

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 50_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('are each counted once an order, under their latest campaign, in their own business', async () => {
    const { a, b } = fixtures;
    await orderFrom(a, { adId: 'ad-1', utmCampaign: 'Winter' }, '2026-01-01Z');
    await orderFrom(a, { adId: 'ad-1', utmCampaign: 'Spring' }, '2026-02-01Z');
    await orderFrom(a, { utmCampaign: 'No ad' }, '2026-02-02Z');
    await orderFrom(a, null, '2026-02-03Z');
    await orderFrom(b, { adId: 'ad-b' }, '2026-02-01Z');
    const other = await orderFrom(a, { adId: 'ad-2' }, '2026-02-01Z');
    await kit.sql('UPDATE cod_order_item SET "productId" = 4 WHERE "codOrderId" = $1', [other]);

    const adsOf = async (business: BusinessFixture) =>
      server.app.get(ProductAdIdsReader).of(await kit.scopeOf(business), PRODUCT, MANY);

    expect(await adsOf(a)).toEqual([{ adId: 'ad-1', campaign: 'Spring', orders: 2 }]);
    expect(await adsOf(b)).toEqual([{ adId: 'ad-b', campaign: null, orders: 1 }]);
  });

  it('are neither listed nor known by their spam orders, and are listed up to a number', async () => {
    const { a } = fixtures;
    const reader = server.app.get(ProductAdIdsReader);
    const scope = await kit.scopeOf(a);
    await orderFrom(a, { adId: 'ad-rare' }, '2026-03-01Z');
    const spam = await orderFrom(a, { adId: 'ad-of-a-bot' }, '2026-03-01Z');
    await kit.sql('UPDATE cod_order SET "isSpam" = true WHERE id = $1', [spam]);

    expect((await reader.of(scope, PRODUCT, MANY)).map(({ adId }) => adId)).toEqual(['ad-1', 'ad-rare']);
    expect((await reader.of(scope, PRODUCT, 1)).map(({ adId }) => adId)).toEqual(['ad-1']);
    expect([
      await reader.isOf(scope, PRODUCT, 'ad-rare'),
      await reader.isOf(scope, PRODUCT, 'ad-of-a-bot'),
      await reader.isOf(scope, PRODUCT, 'ad-2'),
      await reader.isOf(await kit.scopeOf(fixtures.b), PRODUCT, 'ad-1'),
    ]).toEqual([true, false, false, false]);
  });
});
