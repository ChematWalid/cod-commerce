import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_returnitemdata_${String(process.pid)}`;
const COMPONENT_MIGRATION = 1799500000004;
const BUSINESSES = ['7600000000000000100', '7600000000000000200'] as const;
const OLD_INDEX = [{ name: 'return_record_item_line', isUnique: true, isValid: true, isPartial: false }];
const NEW_INDEXES = [
  { name: 'return_record_item_packed', isUnique: true, isValid: true, isPartial: true },
  { name: 'return_record_item_plain', isUnique: true, isValid: true, isPartial: true },
];

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('the migration of the products of a pack in a return', () => {
  let env: AppEnv;
  let client: Client;

  const itemsOf = async () =>
    (await client.query<Record<string, unknown>>('SELECT * FROM return_record_item ORDER BY id')).rows;
  const uniqueIndexes = async () =>
    (
      await client.query<Record<string, unknown>>(
        `SELECT named.relname AS name, own.indisunique AS "isUnique", own.indisvalid AS "isValid",
           own.indpred IS NOT NULL AS "isPartial"
         FROM pg_index own JOIN pg_class named ON named.oid = own.indexrelid
         WHERE own.indrelid = 'return_record_item'::regclass AND own.indisunique AND named.relname LIKE 'return_record_item_%'
         ORDER BY named.relname`,
      )
    ).rows;
  const insertItem = (id: string, businessId: string, extra: Record<string, string> = {}) => {
    const row = {
      id,
      businessId,
      storeId: businessId,
      returnId: '1',
      itemId: '5',
      variantId: 7,
      quantity: 2,
      ...extra,
    };
    const columns = Object.keys(row).map((column) => `"${column}"`);
    const values = columns.map((_column, at) => `$${String(at + 1)}`);
    return client.query(
      `INSERT INTO return_record_item (${columns.join(', ')}) VALUES (${values.join(', ')})`,
      Object.values(row),
    );
  };

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await client.query('SET session_replication_role = replica');
    await migrateUp(env);
    await revertThrough(env, COMPONENT_MIGRATION);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('keeps the returns there are, also when it runs again after it was interrupted', async () => {
    for (const [at, businessId] of BUSINESSES.entries()) await insertItem(String(at + 1), businessId);
    const before = await itemsOf();
    const indexesBefore = await uniqueIndexes();
    await client.query('ALTER TABLE return_record_item ADD COLUMN "componentId" bigint');
    await client.query('CREATE INDEX return_record_item_plain ON return_record_item ("businessId")');

    await migrateUp(env);

    expect(indexesBefore).toEqual(OLD_INDEX);
    expect(await uniqueIndexes()).toEqual(NEW_INDEXES);
    expect(await itemsOf()).toEqual(before.map((item) => ({ ...item, componentId: null })));
    await expect(insertItem('3', BUSINESSES[0])).rejects.toMatchObject({ code: '23505' });
  });

  it('is not reverted while a return names a product of a pack', async () => {
    await insertItem('4', BUSINESSES[1], { componentId: '91' });

    await expect(revertThrough(env, COMPONENT_MIGRATION)).rejects.toThrow('single products of a pack');
    expect(await uniqueIndexes()).toEqual(NEW_INDEXES);
    expect(await itemsOf()).toHaveLength(3);

    await client.query('DELETE FROM return_record_item WHERE "componentId" IS NOT NULL');
    await revertThrough(env, COMPONENT_MIGRATION);
    expect(await uniqueIndexes()).toEqual(OLD_INDEX);
    expect(await itemsOf()).toHaveLength(2);
  });

  it('is reverted again after a revert that was interrupted', async () => {
    const oneIndex =
      'CREATE UNIQUE INDEX return_record_item_line ON return_record_item ("businessId", "returnId", "itemId")';
    for (const interrupted of [
      [oneIndex, 'DROP INDEX return_record_item_packed'],
      [oneIndex, 'ALTER TABLE return_record_item DROP COLUMN "componentId"'],
    ]) {
      await migrateUp(env);
      for (const statement of interrupted) await client.query(statement);

      await revertThrough(env, COMPONENT_MIGRATION);

      expect(await uniqueIndexes()).toEqual(OLD_INDEX);
      expect(await itemsOf()).toHaveLength(2);
    }
  });
});
