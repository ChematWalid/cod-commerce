import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { OUTBOX_SCHEMAS, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import {
  createPluginTestEnvironment,
  loadPluginTestDbConfig,
  PLUGIN_TEST_INITIAL_DATA,
  withPartitionedSchemas,
} from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogPlugin } from '../../catalog.plugin';
import { ProductOrderManagersReader } from '../../infrastructure/product-order-managers.reader';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const BUSINESS_A = '9570001';
const BUSINESS_B = '9570002';
const STORE_A = '9571001';
const STORE_B = '9571002';

const { server } = createPluginTestEnvironment({
  plugins: [
    PlatformPartitionsPlugin,
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId: 957 }),
    PlatformJobsPlugin.init({ redisUrl: TEST_REDIS_URL, appEnv: 'test-catalog-order-managers' }),
    PlatformOutboxPlugin,
    CatalogPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});
withPartitionedSchemas(server, OUTBOX_SCHEMAS, PartitionMaintenanceService);

/** One product settings row (test-only direct SQL) with its order managers. */
interface SettingsSeed {
  readonly id: string;
  readonly business: string;
  readonly store: string;
  readonly productId: number;
  readonly managers: readonly string[];
}

async function seedSettings({ id, business, store, productId, managers }: SettingsSeed): Promise<void> {
  await server.app.get(TransactionalConnection).rawConnection.query(
    `INSERT INTO catalog_product_settings ("id", "businessId", "storeId", "productId", "isFragile",
       "allowParcelOpening", "allowOutOfStockOrders", "soldOut", "quantityRulesEnabled", "quantityMin",
       "quantityStep", "orderManagerIds", "customAttributes", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, false, false, false, false, false, 1, 1, $5, '[]', now(), now())`,
    [id, business, store, productId, [...managers]],
  );
}

async function managersOf(business: string, store: string, productIds: string[]): Promise<readonly string[]> {
  const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
  return server.app
    .get(ProductOrderManagersReader)
    .of(new RequestTenantScope(ctx, toBusinessId(business)), store, productIds);
}

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  await seedSettings({ id: '9572001', business: BUSINESS_A, store: STORE_A, productId: 3, managers: ['801', '802'] });
  await seedSettings({ id: '9572002', business: BUSINESS_A, store: STORE_A, productId: 4, managers: ['802', '803'] });
  await seedSettings({ id: '9572003', business: BUSINESS_B, store: STORE_B, productId: 3, managers: ['901'] });
});

afterAll(async () => {
  await server.destroy();
});

describe('product order managers (D4407)', () => {
  it("lists the distinct managers of the order's products in the store", async () => {
    // Act
    const managers = await managersOf(BUSINESS_A, STORE_A, ['3', '4', '5']);

    // Assert
    expect([...managers].sort()).toEqual(['801', '802', '803']);
  });

  it("never reads business B's product managers from business A's scope", async () => {
    // Act
    const crossed = await managersOf(BUSINESS_A, STORE_B, ['3']);
    const own = await managersOf(BUSINESS_B, STORE_B, ['3']);

    // Assert
    expect(crossed).toEqual([]);
    expect(own).toEqual(['901']);
  });

  it('reads nothing for an order without products', async () => {
    // Act
    const managers = await managersOf(BUSINESS_A, STORE_A, []);

    // Assert
    expect(managers).toEqual([]);
  });
});
