import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_salarykeysdata_${String(process.pid)}`;
const MIGRATION = 1799900000000;
const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'];
const [A, B] = ['7610000000000000100', '7610000000000000200'];

interface PlantedRole {
  readonly id: string;
  readonly businessId: string | undefined;
  readonly builtInKey: string | null;
  readonly before: readonly string[];
  readonly after: readonly string[];
}

const ROLES: readonly PlantedRole[] = [
  {
    id: '7610000000000000001',
    businessId: A,
    builtInKey: null,
    before: ['team.members.view', 'team.members.edit'],
    after: ['team.members.view', 'team.members.edit', ...SALARY_KEYS],
  },
  {
    id: '7610000000000000002',
    businessId: B,
    builtInKey: null,
    before: ['team.members.edit', 'finance.records.view', 'orders.view'],
    after: ['team.members.edit', 'orders.view', ...SALARY_KEYS],
  },
  {
    id: '7610000000000000003',
    businessId: A,
    builtInKey: null,
    before: ['finance.records.add', 'finance.expenses.view', 'finance.records.delete', 'finance.expenses.delete'],
    after: ['finance.expenses.view'],
  },
  { id: '7610000000000000004', businessId: A, builtInKey: null, before: ['orders.view'], after: ['orders.view'] },
  {
    id: '7610000000000000005',
    businessId: A,
    builtInKey: 'manager',
    before: ['team.members.edit', 'finance.records.view'],
    after: ['team.members.edit'],
  },
];

const byId = (permissionsOf: (role: PlantedRole) => readonly string[]) =>
  Object.fromEntries(ROLES.map((role) => [role.id, permissionsOf(role)]));

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('the migration of the keys for profit, costs, ad spend and pay', () => {
  let env: AppEnv;
  let client: Client;

  const storedPermissions = async (): Promise<Record<string, string[]>> => {
    const { rows } = await client.query<{ id: string; permissions: string[] }>(
      'SELECT id::text, permissions FROM business_role WHERE id = ANY ($1::bigint[])',
      [ROLES.map(({ id }) => id)],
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

  it('keeps what custom roles could do with salaries, drops the keys that opened nothing, and gives nobody another key', async () => {
    await migrateUp(env);
    await revertThrough(env, MIGRATION);
    for (const { id, businessId, builtInKey, before } of ROLES) {
      await client.query(
        `INSERT INTO business_role ("id", "businessId", "name", "nameKey", "builtInKey", "permissions", "createdAt", "updatedAt")
         VALUES ($1::bigint, $2, 'Synthetic', 'synthetic-' || $1::text, $3, $4, now(), now())`,
        [id, businessId, builtInKey, before],
      );
    }

    await migrateUp(env);
    const migrated = await storedPermissions();
    await revertThrough(env, MIGRATION);
    const reverted = await storedPermissions();
    await migrateUp(env);

    expect(migrated).toEqual(byId(({ after }) => after));
    expect(reverted).toEqual(byId(({ after }) => after.filter((key) => !SALARY_KEYS.includes(key))));
    expect(await storedPermissions()).toEqual(migrated);
  });
});
