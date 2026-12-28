import { randomBytes } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import { type OutboxConsumer, OutboxConsumerRegistry, type OutboxDelivery } from '@cod/plugin-platform-outbox';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UPDATE_GLOBAL_LANGUAGES } from '../isolation/intake-admin-queries';
import { type IntakeBusiness, type IntakeWorldPorts, provisionIntakeBusiness, sqlOf } from '../isolation/intake-world';
import { aCountedVariant, inBusiness, moveOrder, placeOrder } from '../isolation/stock-world';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
import {
  afterE2eInit,
  buildE2eConfig,
  E2E_INITIAL_DATA,
  e2eBullPrefix,
  e2eEnv,
  removeBullKeys,
} from './support/e2e-config';
import { E2E_PORTS } from './support/ports';
import { sendRaw } from './support/signed-request';

const SUITE = 'p6-sold-out-projection';
const PORT = E2E_PORTS.p6SoldOutProjection;
const PASSWORD = 'synthetic-p6-sold-out-projection-password';
const PROJECTION = 'storefront-projection';
const BOOT_TIMEOUT_MS = 300_000;
const SHELF = 2;

describe('the storefront list of a store that hides what is sold out', () => {
  const env = e2eEnv();
  const { server, adminClient } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT }));
  const key = parseInternalKeys(env.INTERNAL_HMAC_KEYS).find(({ kid }) => kid === env.INTERNAL_HMAC_ACTIVE_KID);
  const ports: IntakeWorldPorts = {
    app: () => server.app,
    send: (call) => {
      if (key === undefined) throw new Error('INTERNAL_HMAC_KEYS holds no active signing key');
      return sendRaw({
        port: PORT,
        method: storefrontMethodOf(call),
        path: call.path,
        host: `api.${env.PLATFORM_DOMAIN}`,
        headers: storefrontHeadersOf(key, call),
        body: storefrontBodyOf(call),
      });
    },
  };
  let business: IntakeBusiness;
  let handle: OutboxConsumer['handle'];

  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    sqlOf(server.app)<T>(statement, parameters);

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(UPDATE_GLOBAL_LANGUAGES);
    const suffix = randomBytes(3).toString('hex');
    business = await provisionIntakeBusiness(server.app, { label: 'A', suffix, password: PASSWORD, price: 3_500 });
    await sql(`UPDATE store SET "soldOutBehavior" = 'hide' WHERE id = $1`, [business.storeId]);
    const projection = server.app.get(OutboxConsumerRegistry).get(PROJECTION);
    handle = projection.handle.bind(projection);
    vi.spyOn(projection, 'handle').mockResolvedValue();
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  const aCountedProduct = async () => {
    const variantId = await aCountedVariant(server.app, business, SHELF);
    const [product] = await sql<{ id: string }>('SELECT "productId"::text AS id FROM product_variant WHERE id = $1', [
      variantId,
    ]);
    if (product === undefined) throw new Error('the variant has no product');
    await sql(`UPDATE product SET "customFieldsStatus" = 'active' WHERE id = $1`, [product.id]);
    await sql('INSERT INTO inventory_item (id, "businessId", "storeId", "variantId") VALUES ($1::bigint, $2, $3, $4)', [
      variantId,
      business.businessId,
      business.storeId,
      variantId,
    ]);
    return { variantId, productId: product.id };
  };

  const newsOf = (productId: string) =>
    sql<Pick<OutboxDelivery, 'outboxId' | 'payload'>>(
      `SELECT id::text AS "outboxId", payload FROM outbox_event
       WHERE topic = 'product.changed' AND "aggregateId" = $1 ORDER BY id`,
      [productId],
    );

  const deliver = ({ outboxId, payload }: Pick<OutboxDelivery, 'outboxId' | 'payload'>): Promise<void> => {
    const { businessId, storeId } = business;
    const delivery: OutboxDelivery = {
      ...{ outboxId, createdAt: new Date().toISOString(), businessId, storeId, topic: 'product.changed', payload },
      ...{ aggregateId: null, consumer: PROJECTION, idempotencyKey: `${outboxId}:${PROJECTION}`, attempt: 1 },
    };
    return inBusiness(server.app, business, (scope) => handle(delivery, scope));
  };

  const listed = async (productId: string) =>
    (
      await sql<{ soldOut: boolean; listed: boolean }>(
        'SELECT "soldOut", listed FROM storefront_product WHERE "productId" = $1',
        [productId],
      )
    )[0];

  it('lists a product again after a cancel, though an edit showed it sold out before the sale was heard', async () => {
    const { productId, variantId } = await aCountedProduct();
    const edit = { outboxId: '1', payload: { productId, storeId: business.storeId, change: 'updated' } };

    const order = await placeOrder(ports, business, { variantId, phone: '0555000611', quantity: SHELF });
    await deliver(edit);
    const whileOut = await listed(productId);
    await moveOrder(server.app, order, 'Cancelled');
    const news = await newsOf(productId);
    for (const event of news) await deliver(event);

    expect(whileOut).toEqual({ soldOut: true, listed: false });
    expect(news).toHaveLength(2);
    expect(await listed(productId)).toEqual({ soldOut: false, listed: true });
  });
});
