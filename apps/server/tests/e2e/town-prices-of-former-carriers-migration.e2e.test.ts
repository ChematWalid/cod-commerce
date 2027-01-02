import type { Client } from 'pg';
import type { QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TownPricesOfFormerCarriers1801300000000 } from '../../src/migrations/1801300000000-town-prices-of-former-carriers';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_townprices_${String(process.pid)}`;
const WITH_CARRIER = 1;
const WITHOUT_CARRIER = 2;
const TABLES = `
  CREATE TABLE "delivery_fee_group" ("id" bigint, "businessId" bigint, "storeId" bigint, "carrierId" bigint);
  CREATE TABLE "delivery_fee_commune_rate" ("businessId" bigint, "storeId" bigint, "groupId" bigint, "codeOns" integer,
    "baseHome" integer, "baseDesk" integer, "overrideHome" integer, "overrideDesk" integer, "deliveryEnabled" boolean,
    "deskEnabled" boolean);
  INSERT INTO "delivery_fee_group" VALUES (${String(WITH_CARRIER)}, 7, 70, 77), (${String(WITHOUT_CARRIER)}, 7, 70, NULL)`;

describe('the migration that drops the town prices of a carrier the option no longer names', () => {
  let client: Client;

  const town = (groupId: number, codeOns: number, baseHome: number | null, overrideHome: number | null) =>
    client.query('INSERT INTO "delivery_fee_commune_rate" VALUES (7, 70, $1, $2, $3, $3, $4)', [
      ...[groupId, codeOns, baseHome, overrideHome],
    ]);

  beforeAll(async () => {
    client = await connectTo(await createDatabase(DATABASE_NAME));
    await client.query(TABLES);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it("keeps what the merchant set, and the prices of an option's own carrier", async () => {
    await town(WITH_CARRIER, 1601, 600, null);
    await town(WITHOUT_CARRIER, 1601, 600, null);
    await town(WITHOUT_CARRIER, 1602, 600, 700);
    await town(WITHOUT_CARRIER, 1603, null, 800);

    await new TownPricesOfFormerCarriers1801300000000().up(client as unknown as QueryRunner);

    const { rows } = await client.query(
      `SELECT "groupId"::int AS option, "codeOns" AS town, "baseHome" AS carrier, "overrideHome" AS merchant
       FROM "delivery_fee_commune_rate" ORDER BY 1, 2`,
    );
    expect(rows).toEqual([
      { option: WITH_CARRIER, town: 1601, carrier: 600, merchant: null },
      { option: WITHOUT_CARRIER, town: 1602, carrier: null, merchant: 700 },
      { option: WITHOUT_CARRIER, town: 1603, carrier: null, merchant: 800 },
    ]);
  });
});
