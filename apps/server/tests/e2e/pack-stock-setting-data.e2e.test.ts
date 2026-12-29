import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_packstockdata_${String(process.pid)}`;
const NULLABLE_MIGRATION = 1799700000000;
const PLANTED = [
  { id: '1', businessId: '7600000000000000100', type: 'pack', allows: true },
  { id: '2', businessId: '7600000000000000200', type: 'pack', allows: false },
  { id: '3', businessId: '7600000000000000100', type: 'physical', allows: true },
  { id: '4', businessId: '7600000000000000200', type: 'physical', allows: false },
] as const;

const INSERT_SETTINGS_SQL = `
  WITH made AS (INSERT INTO product (enabled, "customFieldsType") VALUES (true, $3) RETURNING id)
  INSERT INTO catalog_product_settings ("id", "businessId", "storeId", "productId", "isFragile", "allowParcelOpening",
    "allowOutOfStockOrders", "soldOut", "quantityRulesEnabled", "quantityMin", "quantityStep", "orderManagerIds",
    "customAttributes", "createdAt", "updatedAt")
  SELECT $1, $2, $2, made.id, false, false, $4, false, false, 1, 1, '{}', '[]', now(), now() FROM made`;

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('the migrations of the stock setting of packs', () => {
  let env: AppEnv;
  let client: Client;

  const settingsById = async (): Promise<Record<string, boolean | null>> => {
    const { rows } = await client.query<{ id: string; allows: boolean | null }>(
      'SELECT id::text, "allowOutOfStockOrders" AS allows FROM catalog_product_settings ORDER BY id',
    );
    return Object.fromEntries(rows.map(({ id, allows }) => [id, allows]));
  };

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await migrateUp(env);
    await revertThrough(env, NULLABLE_MIGRATION);
    for (const { id, businessId, type, allows } of PLANTED) {
      await client.query(INSERT_SETTINGS_SQL, [id, businessId, type, allows]);
    }
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('packs hold null, other products keep theirs, in every business; down gives packs a value again', async () => {
    await migrateUp(env);
    const migrated = await settingsById();
    await revertThrough(env, NULLABLE_MIGRATION);
    const reverted = await settingsById();
    const refused = client.query('UPDATE catalog_product_settings SET "allowOutOfStockOrders" = NULL');
    await expect(refused).rejects.toMatchObject({ code: '23502' });
    await migrateUp(env);

    expect(migrated).toEqual({ 1: null, 2: null, 3: true, 4: false });
    expect(reverted).toEqual({ 1: true, 2: true, 3: true, 4: false });
    expect(await settingsById()).toEqual(migrated);
  });
});
