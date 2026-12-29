import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_orderitemdata_${String(process.pid)}`;
const COMPONENT_MIGRATION = 1799500000001;
const BUSINESS = '7600000000000000100';

describe('the migration of what a pack order holds', () => {
  let env: AppEnv;
  let client: Client;

  const rowsOf = async (table: string) => (await client.query(`SELECT 1 FROM ${table}`)).rowCount;
  const expectRefusal = async () => {
    await expect(revertThrough(env, COMPONENT_MIGRATION)).rejects.toThrow('orders that hold packs');
  };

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

  it('is not reverted while a product of a pack is held', async () => {
    await client.query(
      `INSERT INTO cod_order_item_component
         ("id", "businessId", "storeId", "itemId", "productId", "variantId", "quantity", "listPrice", "shareTotal")
       VALUES (1, $1, $1, 5, 6, 7, 1, 100, 100)`,
      [BUSINESS],
    );

    await expectRefusal();
    expect(await rowsOf('cod_order_item_component')).toBe(1);
  });

  it('is not reverted while an order line is marked as in a pack, and is once none is', async () => {
    await client.query('DELETE FROM cod_order_item_component');
    await client.query(
      `INSERT INTO order_line
         ("quantity", "listPriceIncludesTax", "adjustments", "taxLines", "productVariantId", "listPrice",
          "customFieldsIspackcontent")
       VALUES (1, true, '[]', '[]', 7, 0, true)`,
    );

    await expectRefusal();
    expect(await rowsOf('cod_order_item_component')).toBe(0);

    await client.query('UPDATE order_line SET "customFieldsIspackcontent" = false');
    await revertThrough(env, COMPONENT_MIGRATION);
    await expect(rowsOf('cod_order_item_component')).rejects.toMatchObject({ code: '42P01' });
    expect(await rowsOf('order_line')).toBe(1);
  });
});
