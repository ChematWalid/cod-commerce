import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_orderlinenames_${String(process.pid)}`;
const FILLED_MIGRATION = 1801000000003;
const BUSINESS = '7600000000000000100';

describe('the migration that names the lines of old orders', () => {
  let env: AppEnv;
  let client: Client;

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await client.query('SET session_replication_role = replica');
    await runMigrations(buildVendureConfig(env, 'migrate'));
    resetConfig();
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('takes the name of today in the language of the store, and leaves a saved one and an unknown variant', async () => {
    await revertThrough(env, FILLED_MIGRATION);
    await client.query(
      `INSERT INTO channel (id, code, token, "defaultLanguageCode", "availableLanguageCodes", "defaultCurrencyCode",
         "availableCurrencyCodes", "pricesIncludeTax")
       VALUES (901, 'named', 'named', 'ar', 'ar', 'DZD', 'DZD', true)`,
    );
    await client.query(
      `INSERT INTO "store" ("id", "businessId", "storeId", "channelId", "sellerId", "name", "language", "subdomain",
         "status", "createdAt", "updatedAt")
       VALUES ($1, $1, $1, 901, 1, 'Named', 'ar', 'named-lines', 'active', now(), now())`,
      [BUSINESS],
    );
    await client.query(
      `INSERT INTO product_variant_translation ("languageCode", name, "baseId")
       VALUES ('en', 'Shirt', 31), ('ar', 'قميص', 31)`,
    );
    await client.query(
      `INSERT INTO cod_order_item (id, "businessId", "storeId", "codOrderId", "variantId", quantity, "unitPrice",
         "totalPrice", "offerIds", "variantName")
       VALUES (1, $1, $1, 5, 31, 1, 100, 100, '{}', NULL), (2, $1, $1, 5, 31, 1, 100, 100, '{}', 'As ordered'),
              (3, $1, $1, 5, 99, 1, 100, 100, '{}', NULL)`,
      [BUSINESS],
    );

    await runMigrations(buildVendureConfig(env, 'migrate'));
    resetConfig();

    const { rows } = await client.query<{ variantName: string | null }>(
      'SELECT "variantName" FROM cod_order_item ORDER BY id',
    );
    expect(rows.map(({ variantName }) => variantName)).toEqual(['قميص', 'As ordered', null]);
  });
});
