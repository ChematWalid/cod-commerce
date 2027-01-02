import { randomBytes } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import { TransactionalConnection } from '@vendure/core';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StockLocations1799600000000 } from '../../src/migrations/1799600000000-stock-locations';
import { GoodsPlaces1799610000000 } from '../../src/migrations/1799610000000-goods-places';
import { StockTransfers1799620000000 } from '../../src/migrations/1799620000000-stock-transfers';
import { ToldMoves1799630000000 } from '../../src/migrations/1799630000000-told-moves';
import { ReturnPlaces1799640000000 } from '../../src/migrations/1799640000000-return-places';
import { LostPlaces1799650000000 } from '../../src/migrations/1799650000000-lost-places';
import { CountsPerLocation1799660000000 } from '../../src/migrations/1799660000000-counts-per-location';
import { MissingSettlements1799800000000 } from '../../src/migrations/1799800000000-missing-settlements';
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

    await runMigrationStep(server.app, new MissingSettlements1799800000000(), 'down');
    await runMigrationStep(server.app, new CountsPerLocation1799660000000(), 'down');
    await runMigrationStep(server.app, new LostPlaces1799650000000(), 'down');
    await runMigrationStep(server.app, new ReturnPlaces1799640000000(), 'down');
    await runMigrationStep(server.app, new ToldMoves1799630000000(), 'down');
    await runMigrationStep(server.app, new StockTransfers1799620000000(), 'down');
    await runMigrationStep(server.app, new GoodsPlaces1799610000000(), 'down');
    await runMigrationStep(server.app, new StockLocations1799600000000(), 'down');
    await runMigrationStep(server.app, new StockLocations1799600000000(), 'up');
    await runMigrationStep(server.app, new GoodsPlaces1799610000000(), 'up');
    await runMigrationStep(server.app, new StockTransfers1799620000000(), 'up');
    await runMigrationStep(server.app, new ToldMoves1799630000000(), 'up');
    await runMigrationStep(server.app, new ReturnPlaces1799640000000(), 'up');
    await runMigrationStep(server.app, new LostPlaces1799650000000(), 'up');
    await runMigrationStep(server.app, new CountsPerLocation1799660000000(), 'up');
    await runMigrationStep(server.app, new MissingSettlements1799800000000(), 'up');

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

  it('takes earlier counts as counts of every location, and mended and lost units as at the rest', async () => {
    const [business] = businesses;
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    const migration = new CountsPerLocation1799660000000();
    await runner.startTransaction();
    try {
      await migration.down(runner);
      await runner.query(`SET LOCAL session_replication_role = replica`);
      const scope = [business?.businessId, business?.storeId, 900_042];
      await runner.query(
        `INSERT INTO "inventory_item" ("businessId", "storeId", "id", "variantId", "shelfCounts", "mendedSinceCount")
         VALUES ($1, $2, 71, $3, 3, 2)`,
        scope,
      );
      await runner.query(
        `INSERT INTO "goods_out" ("businessId", "storeId", "id", "codOrderId", "variantId", "isCounted", "countedVariantId",
           "journalledLostFromShelf") VALUES ($1, $2, 72, 73, $3, true, $3, 4)`,
        scope,
      );
      await runner.query(
        `INSERT INTO "goods_move" ("businessId", "storeId", "movementId", "codOrderId", "variantId", "fulfilmentId", "units",
           "isCounted", "countedVariantId", "shelfCounts") VALUES ($1, $2, 900074, 73, $3, 900075, -4, true, $3, 1)`,
        scope,
      );

      await migration.up(runner);

      const rowsOf = (columns: string, table: string): Promise<unknown> =>
        runner.query(
          `SELECT ${columns} FROM "${table}" WHERE "businessId" = $1 AND "storeId" = $2 AND "variantId" = $3`,
          scope,
        );
      const rest = business?.storeId;
      expect(await rowsOf('"shelfCounts", "lastWholeCount"', 'inventory_item')).toEqual([
        { shelfCounts: 3, lastWholeCount: 3 },
      ]);
      expect(await rowsOf('"locationId", "lastCount", "mendedSinceCount"', 'shelf_count')).toEqual([
        { locationId: rest, lastCount: 0, mendedSinceCount: 2 },
      ]);
      expect(await rowsOf('"locationId", units, "shelfCounts"', 'goods_lost_place')).toEqual([
        { locationId: rest, units: 4, shelfCounts: 1 },
      ]);
      await runner.query(
        `UPDATE "inventory_item" SET "shelfCounts" = 1 WHERE "businessId" = $1 AND "storeId" = $2 AND "variantId" = $3`,
        scope,
      );
      await migration.down(runner);
      expect(await rowsOf('"mendedSinceCount"', 'inventory_item')).toEqual([{ mendedSinceCount: 2 }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  describe('the moves the history has, worked out from the net it was told', () => {
    const CASES = [
      { orderId: 1, net: 2, moves: [[2, 'Shipped']], told: [true] },
      { orderId: 2, net: 0, moves: [[2, 'Shipped']], told: [false] },
      {
        orderId: 3,
        net: 2,
        moves: [
          [2, 'Cancelled'],
          [-2, 'Cancelled'],
        ],
        told: [true, false],
      },
      {
        orderId: 4,
        net: 0,
        moves: [
          [2, 'Cancelled'],
          [-2, 'Cancelled'],
        ],
        told: [true, true],
      },
      {
        orderId: 5,
        net: 0,
        moves: [
          [2, 'Cancelled'],
          [-2, 'Cancelled'],
          [2, 'Shipped'],
        ],
        told: [true, true, false],
      },
      { orderId: 6, net: 0, moves: [[2, 'Pending']], told: [false] },
    ] as const;

    it('marks them, and gives the net back when undone', async () => {
      const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      const migration = new ToldMoves1799630000000();
      await runner.startTransaction();
      try {
        await runner.query(`CREATE TEMP TABLE "fulfillment" ("id" serial, "state" text) ON COMMIT DROP`);
        await runner.query(`CREATE TEMP TABLE "goods_move" ("movementId" serial, "businessId" bigint DEFAULT 7, "storeId" bigint DEFAULT 5,
          "codOrderId" bigint, "variantId" int DEFAULT 42, "fulfilmentId" int, "units" int, "isCounted" boolean DEFAULT true) ON COMMIT DROP`);
        await runner.query(`CREATE TEMP TABLE "goods_out" ("businessId" bigint DEFAULT 7, "storeId" bigint DEFAULT 5,
          "codOrderId" bigint, "variantId" int DEFAULT 42, "journalledNet" int) ON COMMIT DROP`);
        for (const { orderId, net, moves } of CASES) {
          await runner.query(`INSERT INTO "goods_out" ("codOrderId", "journalledNet") VALUES ($1, $2)`, [orderId, net]);
          for (const [units, state] of moves) {
            await runner.query(
              `WITH sent AS (INSERT INTO "fulfillment" ("state") VALUES ($3) RETURNING id)
               INSERT INTO "goods_move" ("codOrderId", "units", "fulfilmentId") SELECT $1, $2, id FROM sent`,
              [orderId, units, state],
            );
          }
        }

        await migration.up(runner);
        const marked = (await runner.query(
          `SELECT array_agg("isTold" ORDER BY "movementId") AS told FROM "goods_move" GROUP BY "codOrderId" ORDER BY "codOrderId"`,
        )) as { told: boolean[] }[];
        await migration.down(runner);
        const nets = (await runner.query(`SELECT "journalledNet" AS net FROM "goods_out" ORDER BY "codOrderId"`)) as {
          net: number;
        }[];

        expect(marked.map(({ told }) => told)).toEqual(CASES.map(({ told }) => told));
        expect(nets.map(({ net }) => net)).toEqual(CASES.map(({ net }) => net));
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });
  });
});
