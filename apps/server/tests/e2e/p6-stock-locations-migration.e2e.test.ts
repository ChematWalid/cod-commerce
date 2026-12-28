import { randomBytes } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';
import { StockTransfers1799620000000 } from '../../src/migrations/1799620000000-stock-transfers';
import { UPDATE_GLOBAL_LANGUAGES } from '../isolation/intake-admin-queries';
import { type IntakeBusiness, provisionIntakeBusiness, sqlOf } from '../isolation/intake-world';
import { runMigrationStep } from '../isolation/stock-world';
import { afterE2eInit, buildE2eConfig, E2E_INITIAL_DATA, e2eBullPrefix, removeBullKeys } from './support/e2e-config';
import { E2E_PORTS } from './support/ports';

const SUITE = 'p6-stock-locations-migration';
const PASSWORD = 'synthetic-p6-stock-locations-password';
const BOOT_TIMEOUT_MS = 300_000;
const RAW_STORE_ID = '7600000001';

describe('the stock locations migration on stores that exist already', () => {
  const config = buildE2eConfig({}, { suite: SUITE, port: E2E_PORTS.p6StockLocationsMigration });
  const { server, adminClient } = createTestEnvironment(config);
  const businesses: IntakeBusiness[] = [];
  const firstLocations = () =>
    sqlOf(server.app)<Record<string, unknown>>(
      `SELECT location."businessId", location."storeId", location."name" = store."name" AS "isNamedAfterItsStore",
              location."kind", location."holdsRest", location."isDefault", location."shipsFromHere", location."isOpen",
              location."closedAt"
         FROM inventory_location location JOIN store ON store.id = location."storeId" ORDER BY location."storeId"`,
    );

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(UPDATE_GLOBAL_LANGUAGES);
    for (const label of ['A', 'B'] as const) {
      const suffix = randomBytes(3).toString('hex');
      businesses.push(await provisionIntakeBusiness(server.app, { label, suffix, password: PASSWORD, price: 3_500 }));
    }
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('gives each one the location a new store gets, and can be undone and run again', async () => {
    const madeWithTheStores = await firstLocations();

    await runMigrationStep(server.app, new StockTransfers1799620000000(), 'down');
    await runMigrationStep(server.app, new GoodsPlaces1799610000000(), 'down');
    await runMigrationStep(server.app, new StockLocations1799600000000(), 'down');
    await runMigrationStep(server.app, new StockLocations1799600000000(), 'up');
    await runMigrationStep(server.app, new GoodsPlaces1799610000000(), 'up');
    await runMigrationStep(server.app, new StockTransfers1799620000000(), 'up');

    expect(madeWithTheStores.map(({ storeId }) => storeId)).toEqual(
      expect.arrayContaining(businesses.map(({ storeId }) => storeId)),
    );
    expect(madeWithTheStores[0]).toMatchObject({
      ...{ isNamedAfterItsStore: true, kind: 'warehouse', holdsRest: true, isDefault: true },
      ...{ shipsFromHere: true, isOpen: true, closedAt: null },
    });
    expect(await firstLocations()).toEqual(madeWithTheStores);
  });

  it('gives a store written by a server that knows no locations exactly one, the default that holds the rest', async () => {
    await sqlOf(server.app)(
      `INSERT INTO "store" ("id", "businessId", "storeId", "channelId", "sellerId", "name", "language", "subdomain",
         "status", "createdAt", "updatedAt")
       VALUES ($1, $2, $1, 900001, 1, 'Synthetic', 'ar', 'p6-raw-store', 'active', now(), now())`,
      [RAW_STORE_ID, businesses[0]?.businessId],
    );

    expect((await firstLocations()).filter(({ storeId }) => storeId === RAW_STORE_ID)).toEqual([
      {
        ...{ businessId: businesses[0]?.businessId, storeId: RAW_STORE_ID, isNamedAfterItsStore: true },
        ...{ kind: 'warehouse', holdsRest: true, isDefault: true, shipsFromHere: true, isOpen: true, closedAt: null },
      },
    ]);
  });
});
