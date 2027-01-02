import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_receivedday_${String(process.pid)}`;
const MIGRATION = 1800250000000;
const RECEIVED_AT = new Date('2026-12-18T23:00:00.000Z');
const TYPED_AT = new Date('2026-12-20T10:00:00.000Z');

async function migrateUp(env: AppEnv): Promise<void> {
  await runMigrations(buildVendureConfig(env, 'migrate'));
  resetConfig();
}

describe('the migration of the day a payout was received', () => {
  let env: AppEnv;
  let client: Client;

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('gives a payout already recorded the day it was typed', async () => {
    await migrateUp(env);
    await revertThrough(env, MIGRATION);
    await client.query(
      `INSERT INTO carrier_collection ("businessId", id, "carrierAccountId", "coveredAmount", charges, "expectedAmount",
         "receivedAmount", difference, "orderCount", "isOpeningBalance", "createdAt")
         VALUES (7610000000000000100, 7610000000000000101, 8, 1, 0, 1, 1, 0, 1, false, $1)`,
      [TYPED_AT],
    );

    await migrateUp(env);

    const { rows } = await client.query('SELECT "occurredAt", "createdAt" FROM carrier_collection');
    expect(rows).toEqual([{ occurredAt: TYPED_AT, createdAt: TYPED_AT }]);
  });

  it('is not reverted once that would lose a day a member gave', async () => {
    await client.query('UPDATE carrier_collection SET "occurredAt" = $1', [RECEIVED_AT]);

    await expect(revertThrough(env, MIGRATION)).rejects.toThrow('Cannot revert CollectionReceivedDay');
  });
});
