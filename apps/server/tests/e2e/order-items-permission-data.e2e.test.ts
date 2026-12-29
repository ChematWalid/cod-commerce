import { BUILT_IN_ROLES, PERMISSION_CATALOG } from '@cod/shared';
import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_itemskeydata_${String(process.pid)}`;
const ITEMS_KEY_MIGRATION = 1799500000003;
const ITEMS_KEY = 'orders.items.edit';
const BUSINESSES = ['7600000000000000100', '7600000000000000200'];

interface PlantedRole {
  readonly id: string;
  readonly businessId: string | undefined;
  readonly builtInKey: string | null;
  readonly permissions: readonly string[];
}

const custom = (id: string, businessId: string | undefined, permissions: readonly string[]): PlantedRole => ({
  ...{ id, businessId, permissions },
  builtInKey: null,
});
const EDITOR = custom('7600000000000000001', BUSINESSES[0], ['orders.view', 'orders.edit']);
const EDITOR_OF_B = custom('7600000000000000002', BUSINESSES[1], ['orders.edit', 'orders.cancel']);
const VIEWER = custom('7600000000000000003', BUSINESSES[0], ['orders.view']);
const BUILT_IN = { ...custom('7600000000000000004', BUSINESSES[0], ['orders.edit']), builtInKey: 'manager' };

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('the migration of the key for the products of an order', () => {
  let env: AppEnv;
  let client: Client;

  const permissionsById = async (): Promise<Record<string, string[]>> => {
    const { rows } = await client.query<{ id: string; permissions: string[] }>(
      'SELECT id::text, permissions FROM business_role WHERE id >= 7600000000000000001 ORDER BY id',
    );
    return Object.fromEntries(rows.map(({ id, permissions }) => [id, permissions]));
  };

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('keeps every custom role that may edit orders able to do all it did, once, in every business', async () => {
    await migrateUp(env);
    await revertThrough(env, ITEMS_KEY_MIGRATION);
    for (const { id, businessId, builtInKey, permissions } of [EDITOR, EDITOR_OF_B, VIEWER, BUILT_IN]) {
      await client.query(
        `INSERT INTO business_role ("id", "businessId", "name", "nameKey", "builtInKey", "permissions", "createdAt", "updatedAt")
         VALUES ($1::bigint, $2, 'Synthetic', 'synthetic-' || $1::text, $3, $4, now(), now())`,
        [id, businessId, builtInKey, permissions],
      );
    }

    await migrateUp(env);
    const migrated = await permissionsById();
    await revertThrough(env, ITEMS_KEY_MIGRATION);
    const reverted = await permissionsById();
    await migrateUp(env);

    expect(migrated).toEqual({
      [EDITOR.id]: [...EDITOR.permissions, ITEMS_KEY],
      [EDITOR_OF_B.id]: [...EDITOR_OF_B.permissions, ITEMS_KEY],
      [VIEWER.id]: VIEWER.permissions,
      [BUILT_IN.id]: BUILT_IN.permissions,
    });
    expect(reverted[EDITOR.id]).toEqual(EDITOR.permissions);
    expect(await permissionsById()).toEqual(migrated);
  });

  it('names a key of the catalogue that the built-in roles get from their templates', () => {
    expect(PERMISSION_CATALOG.map(({ key }) => key)).toContain(ITEMS_KEY);
    expect(BUILT_IN_ROLES.find(({ key }) => key === 'manager')?.permissions).toContain(ITEMS_KEY);
  });
});
