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
const ITEMS_KEY = 1799500000003;
const LOCATIONS = 1799600000000;
const LOST_PLACES = 1799650000000;
const COUNTS = 1799660000000;
const SALARY_AND_FINANCE_KEYS = 1799900000011;
const COUNT_DATES = 1800900000002;
const [A, B] = ['7620000000000000100', '7620000000000000200'] as const;
const SECOND_LOCATION = '7620000000000000201';
const VARIANT = 900_042;
const ROLE = '7620000000000000301';
const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'];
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

  const permissionsOfRole = async (): Promise<string[] | undefined> =>
    (await client.query<{ permissions: string[] }>('SELECT permissions FROM "business_role" WHERE id = $1', [ROLE]))
      .rows[0]?.permissions;
  const giveRole = (permissions: readonly string[]) =>
    client.query('UPDATE "business_role" SET "permissions" = $2 WHERE id = $1', [ROLE, permissions]);

  it('keeps the rights an owner gave a custom role or took from it, and lets go of those every role was given', async () => {
    await client.query(
      `INSERT INTO "business_role" ("id", "businessId", "name", "nameKey", "permissions", "createdAt", "updatedAt")
       VALUES ($1, $2, 'Synthetic', 'synthetic', '{}', now(), now())`,
      [ROLE, A],
    );

    for (const permissions of [['finance.profit.view'], ['team.members.edit'], ['team.salaries.view']]) {
      await giveRole(permissions);
      await expect(revertThrough(env, SALARY_AND_FINANCE_KEYS)).rejects.toThrow('FinanceAndSalaryPermissions');
      expect(await permissionsOfRole()).toEqual(permissions);
    }

    await giveRole(['team.members.edit', ...SALARY_KEYS, 'orders.edit']);
    await expect(revertThrough(env, ITEMS_KEY)).rejects.toThrow('Cannot revert OrderItemsPermission1799500000003');
    expect(await permissionsOfRole()).toEqual(['team.members.edit', 'orders.edit']);

    await giveRole(['orders.items.edit']);
    await expect(revertThrough(env, ITEMS_KEY)).rejects.toThrow('Cannot revert OrderItemsPermission1799500000003');

    await giveRole(['orders.edit', 'orders.items.edit']);
    await revertThrough(env, ITEMS_KEY);
    expect(await permissionsOfRole()).toEqual(['orders.edit']);
    await client.query('DELETE FROM "business_role" WHERE id = $1', [ROLE]);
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
    await client.query(
      `INSERT INTO "goods_move" ("businessId", "storeId", "movementId", "codOrderId", "variantId", "fulfilmentId", "units",
         "isCounted", "countedVariantId", "shelfCounts") VALUES ($1, $1, 900074, 74, $2, 900075, -4, true, $2, 1)`,
      [A, VARIANT],
    );
    await client.query('SET session_replication_role = origin');
  }

  const setCounts = async (ofTheProduct: number, ofOneLocation: number): Promise<void> => {
    await client.query('UPDATE "inventory_item" SET "lastWholeCount" = $1', [ofTheProduct]);
    await client.query('UPDATE "shelf_count" SET "lastCount" = $1', [ofOneLocation]);
  };

  it('keeps the counts of one location and the place of a loss, and drops what the way there makes again', async () => {
    await migrateUp(env);
    await plantACountAndALossOfStoreA();

    for (const [ofTheProduct, ofOneLocation] of [
      [1, 0],
      [0, 2],
    ] as const) {
      await setCounts(ofTheProduct, ofOneLocation);
      await expect(revertThrough(env, COUNT_DATES)).rejects.toThrow('Cannot revert CountDates1800900000002');
    }
    await setCounts(0, 0);
    await revertThrough(env, COUNT_DATES);
    await setCounts(1, 2);

    await expect(revertThrough(env, COUNTS)).rejects.toThrow('Cannot revert CountsPerLocation1799660000000');
    expect(await idsIn('shelf_count')).toEqual(['72']);

    await client.query('UPDATE "shelf_count" SET "lastCount" = 0');
    await expect(revertThrough(env, COUNTS)).rejects.toThrow('Cannot revert CountsPerLocation1799660000000');
    expect(await idsIn('goods_lost_place')).toEqual(['75']);

    await client.query('UPDATE "goods_lost_place" SET "shelfCounts" = 2');
    await expect(revertThrough(env, COUNTS)).rejects.toThrow('Cannot revert CountsPerLocation1799660000000');
    expect(await idsIn('goods_lost_place')).toEqual(['75']);

    await client.query('UPDATE "goods_move" SET "shelfCounts" = 2');
    await expect(revertThrough(env, LOST_PLACES)).rejects.toThrow('Cannot revert LostPlaces1799650000000');
    await expect(idsIn('shelf_count')).rejects.toMatchObject(NO_TABLE);
    const { rows } = await client.query('SELECT "mendedSinceCount" FROM "inventory_item"');
    expect(rows).toEqual([{ mendedSinceCount: 3 }]);
    expect(await idsIn('goods_lost_place')).toEqual(['75']);

    await client.query('UPDATE "goods_lost_place" SET "units" = 4');
    await revertThrough(env, LOST_PLACES);
    await expect(idsIn('goods_lost_place')).rejects.toMatchObject(NO_TABLE);

    await client.query('DELETE FROM "goods_move"');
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
