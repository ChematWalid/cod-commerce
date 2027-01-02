import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_downrefuses_${String(process.pid)}`;
const WALLETS = 1799200000000;
const CHARGES = 1799300000000;
const LOCATIONS = 1799600000000;
const LOST_PLACES = 1799650000000;
const COUNTS = 1799660000000;
const [A, B] = ['7620000000000000100', '7620000000000000200'] as const;
const SECOND_LOCATION = '7620000000000000201';
const VARIANT = 900_042;
const NO_TABLE = { code: '42P01' };

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('going back past what was recorded', () => {
  let env: AppEnv;
  let client: Client;

  const idsIn = async (table: string): Promise<string[]> =>
    (await client.query<{ id: string }>(`SELECT id::text FROM "${table}" ORDER BY id`)).rows.map(({ id }) => id);

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await migrateUp(env);
    for (const [at, id] of [A, B].entries()) {
      await client.query(
        `INSERT INTO "store" ("id", "businessId", "storeId", "channelId", "sellerId", "name", "language", "subdomain",
           "status", "createdAt", "updatedAt")
         VALUES ($1, $1, $1, $2, 1, 'Synthetic', 'ar', $3, 'active', now(), now())`,
        [id, 900_001 + at, `down-refuses-${String(at)}`],
      );
    }
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  async function plantACountAndALossOfStoreA(): Promise<void> {
    await client.query('SET session_replication_role = replica');
    await client.query(
      `INSERT INTO "inventory_item" ("businessId", "storeId", "id", "variantId", "shelfCounts", "lastWholeCount")
       VALUES ($1, $1, 71, $2, 2, 1)`,
      [A, VARIANT],
    );
    await client.query(
      `INSERT INTO "shelf_count" ("businessId", "storeId", "id", "variantId", "locationId", "lastCount", "mendedSinceCount")
       VALUES ($1, $1, 72, $2, $1, 2, 3)`,
      [A, VARIANT],
    );
    await client.query(
      `INSERT INTO "goods_out" ("businessId", "storeId", "id", "codOrderId", "variantId", "isCounted", "countedVariantId",
         "journalledLostFromShelf") VALUES ($1, $1, 73, 74, $2, true, $2, 4)`,
      [A, VARIANT],
    );
    await client.query(
      `INSERT INTO "goods_lost_place" ("businessId", "storeId", "id", "codOrderId", "variantId", "locationId", "units",
         "shelfCounts") VALUES ($1, $1, 75, 74, $2, $1, 3, 1)`,
      [A, VARIANT],
    );
    await client.query('SET session_replication_role = origin');
  }

  it('keeps the counts of one location and the place of a loss, and drops what the way there makes again', async () => {
    await plantACountAndALossOfStoreA();

    await expect(revertThrough(env, COUNTS)).rejects.toThrow('Cannot revert CountsPerLocation1799660000000');
    expect(await idsIn('shelf_count')).toEqual(['72']);

    await client.query('UPDATE "shelf_count" SET "lastCount" = 0');
    await expect(revertThrough(env, COUNTS)).rejects.toThrow('Cannot revert CountsPerLocation1799660000000');
    expect(await idsIn('goods_lost_place')).toEqual(['75']);

    await client.query('UPDATE "goods_lost_place" SET "shelfCounts" = 2');
    await expect(revertThrough(env, LOST_PLACES)).rejects.toThrow('Cannot revert LostPlaces1799650000000');
    await expect(idsIn('shelf_count')).rejects.toMatchObject(NO_TABLE);
    const { rows } = await client.query('SELECT "mendedSinceCount" FROM "inventory_item"');
    expect(rows).toEqual([{ mendedSinceCount: 3 }]);
    expect(await idsIn('goods_lost_place')).toEqual(['75']);

    await client.query('UPDATE "goods_lost_place" SET "units" = 4');
    await revertThrough(env, LOST_PLACES);
    await expect(idsIn('goods_lost_place')).rejects.toMatchObject(NO_TABLE);

    await client.query('DELETE FROM "goods_out"');
    await client.query('DELETE FROM "inventory_item"');
  });

  it('keeps the locations while a store added or changed one, and drops those every store is given', async () => {
    await migrateUp(env);
    await client.query(
      `INSERT INTO "inventory_location" ("businessId", "storeId", "id", "name", "kind", "holdsRest", "isDefault",
         "shipsFromHere", "isOpen") VALUES ($1, $1, $2, 'Second', 'shop', false, false, true, true)`,
      [B, SECOND_LOCATION],
    );

    await expect(revertThrough(env, LOCATIONS)).rejects.toThrow('Cannot revert StockLocations1799600000000');
    expect(await idsIn('inventory_location')).toEqual([A, B, SECOND_LOCATION]);

    await client.query('DELETE FROM "inventory_location" WHERE id = $1', [SECOND_LOCATION]);
    await client.query(`UPDATE "inventory_location" SET "address" = 'Synthetic street' WHERE id = $1`, [B]);
    await expect(revertThrough(env, LOCATIONS)).rejects.toThrow('Cannot revert StockLocations1799600000000');
    expect(await idsIn('inventory_location')).toEqual([A, B]);

    await client.query('UPDATE "inventory_location" SET "address" = NULL WHERE id = $1', [B]);
    await revertThrough(env, LOCATIONS);
    await expect(idsIn('inventory_location')).rejects.toMatchObject(NO_TABLE);
    expect(await idsIn('store')).toEqual([A, B]);
  });

  it('keeps the wallets and the return fee a business set, and drops those it was given', async () => {
    await migrateUp(env);
    for (const [id, name, returnFee] of [
      [A, null, 200],
      [B, 'Synthetic', 450],
    ] as const) {
      await client.query(
        `INSERT INTO "wallet" ("businessId", "id", "name", "currency", "isDefault", "createdAt")
         VALUES ($1, $1, $2, 'DZD', true, now())`,
        [id, name],
      );
      await client.query(
        `INSERT INTO "finance_settings" ("businessId", "id", "returnFee", "updatedAt") VALUES ($1, $1, $2, now())`,
        [id, returnFee],
      );
    }

    await expect(revertThrough(env, CHARGES)).rejects.toThrow('Cannot revert CarrierCharges1799300000000');
    expect(await idsIn('finance_settings')).toEqual([A, B]);

    await client.query('UPDATE "finance_settings" SET "returnFee" = 200');
    await expect(revertThrough(env, WALLETS)).rejects.toThrow('Cannot revert FinanceWallets1799200000000');
    await expect(idsIn('finance_settings')).rejects.toMatchObject(NO_TABLE);
    expect(await idsIn('wallet')).toEqual([A, B]);

    await client.query('UPDATE "wallet" SET "name" = NULL');
    await revertThrough(env, WALLETS);
    await expect(idsIn('wallet')).rejects.toMatchObject(NO_TABLE);
  });
});
