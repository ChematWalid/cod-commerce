import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_carriersdata_${String(process.pid)}`;
const CARRIERS_MIGRATION = 1797899876257;
const DANGLING = { id: '7600000000000000001', businessId: '7600000000000000100', carrier: '9007199254740993' };
const UNTOUCHED = { id: '7600000000000000002', businessId: '7600000000000000200', carrier: null };
const NEW_ORDER_COLUMNS = ['dispatchedAt', 'trackingNumber'];

type Row = Record<string, unknown>;

/** The migrations alone: the migrate role would also converge the synthetic stores' channels, which do not exist. */
async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

// Issue 292 (D5117): an id written before #153 points at no carrier, as none can exist before their table.
describe('carriers migration with stores', () => {
  let env: AppEnv;
  let client: Client;

  const rows = async (sql: string): Promise<Row[]> => (await client.query<Row>(sql)).rows;
  const stores = (): Promise<Row[]> => rows('SELECT * FROM "store" WHERE "id" >= 7600000000000000001 ORDER BY "id"');
  const orderTable = (): Promise<Row[]> =>
    rows(`SELECT "relfilenode" FROM pg_class WHERE "oid" = 'cod_order'::regclass`);
  const orderColumns = async (): Promise<unknown[]> =>
    (
      await rows(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name = 'cod_order' AND column_name IN ('trackingNumber', 'dispatchedAt') ORDER BY 1`,
      )
    ).map((row) => row['column_name']);

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('clears a dangling default carrier, leaves other stores alone and rewrites no order', async () => {
    // Arrange: the schema just before the migration, with a store of each kind
    await migrateUp(env);
    await revertThrough(env, CARRIERS_MIGRATION);
    for (const [index, store] of [DANGLING, UNTOUCHED].entries()) {
      await client.query(
        `INSERT INTO "store" ("id", "businessId", "storeId", "channelId", "sellerId", "name", "language", "subdomain",
           "defaultDeliveryFeeGroupId", "defaultCarrierId", "status", "createdAt", "updatedAt")
         VALUES ($1, $2, $1, $3, 1, 'Synthetic', 'ar', $4, 8, $5, 'active', '2026-01-01Z', '2026-01-02Z')`,
        [store.id, store.businessId, 900_001 + index, `carriers-data-${String(index)}`, store.carrier],
      );
    }
    const [dangling, untouched] = await stores();
    expect([dangling?.['defaultCarrierId'], untouched?.['defaultCarrierId']]).toEqual([DANGLING.carrier, null]);
    expect(await orderColumns()).toEqual([]);
    const orderFile = await orderTable();

    // Act: up
    await migrateUp(env);

    // Assert
    expect(await stores()).toEqual([{ ...dangling, defaultCarrierId: null }, untouched]);
    expect(await orderColumns()).toEqual(NEW_ORDER_COLUMNS);
    expect(await orderTable()).toEqual(orderFile);

    // Arrange: a carrier credential and one of another provider
    for (const [index, provider] of ['carrier', 'demo'].entries()) {
      await client.query(
        `INSERT INTO "tenant_secret" ("id", "businessId", "provider", "ref", "dataKeyId", "iv", "ciphertext", "tag")
         VALUES ($1, $2, $3, 'synthetic', 1, '\\x00', '\\x00', '\\x00')`,
        [7600000000 + index, DANGLING.businessId, provider],
      );
    }

    // Act: down
    await revertThrough(env, CARRIERS_MIGRATION);

    // Assert: the tables, columns and carrier credentials are gone; a cleared id stays cleared
    expect(
      await rows(`SELECT 1 FROM pg_tables WHERE tablename IN ('carrier_account', 'dispatch_batch', 'parcel')`),
    ).toEqual([]);
    expect(await rows(`SELECT "provider" FROM "tenant_secret"`)).toEqual([{ provider: 'demo' }]);
    expect(await orderColumns()).toEqual([]);
    expect(await stores()).toEqual([{ ...dangling, defaultCarrierId: null }, untouched]);
  });
});
