import type { Client } from 'pg';
import type { QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ParcelEndRecorded1800300000002 } from '../../src/migrations/1800300000002-parcel-end-recorded';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_parcelendrecorded_${String(process.pid)}`;
const SNOWFLAKE_EPOCH_MS = Date.UTC(2025, 0, 1);
const ENDED = '2026-12-30T10:00:00.000Z';
const TOLD = '2027-01-02T08:00:00.000Z';
const CORRECTED = '2027-01-03T08:00:00.000Z';
const TOLD_AGAIN = '2027-01-04T08:00:00.000Z';
const ROW_MADE = '2027-01-05T08:00:00.000Z';
const MADE_AFTER = '2027-01-06T08:00:00.000Z';

const TELLING = { businessId: 7, kind: 'status', status: 'delivered', source: 'carrier', occurredAt: ENDED };

const idMadeAt = (at: string): string => String(BigInt(Date.parse(at) - SNOWFLAKE_EPOCH_MS) << 22n);

const EARLIER = '2026-12-31T08:00:00.000Z';

const TABLES = `
  CREATE TABLE "parcel_end" ("id" bigint, "businessId" bigint, "parcelId" bigint, "end" text, "source" text,
    "endedAt" timestamptz, "afterCorrectionId" bigint);
  CREATE TABLE "parcel_end_correction" ("id" bigint, "businessId" bigint, "correctedAt" timestamptz);
  CREATE TABLE "parcel_event" ("businessId" bigint, "parcelId" bigint, "kind" text, "status" text, "source" text,
    "occurredAt" timestamptz, "recordedAt" timestamptz)`;

describe('the migration that says when the ends of parcels were told', () => {
  let client: Client;

  const end = (id: string, parcelId: number, afterCorrectionId: number | null = null) =>
    client.query(`INSERT INTO "parcel_end" VALUES ($1, 7, $2, 'delivered', 'carrier', $3, $4)`, [
      ...[id, parcelId, ENDED, afterCorrectionId],
    ]);
  const event = (parcelId: number, recordedAt: string, change: Partial<typeof TELLING> = {}) => {
    const { businessId, kind, status, source, occurredAt } = { ...TELLING, ...change };
    return client.query('INSERT INTO "parcel_event" VALUES ($1, $2, $3, $4, $5, $6, $7)', [
      ...[businessId, parcelId, kind, status, source, occurredAt, recordedAt],
    ]);
  };
  const recordedOf = async (parcelId: number): Promise<string[]> =>
    (
      await client.query<{ recordedAt: Date }>(
        'SELECT "recordedAt" FROM "parcel_end" WHERE "parcelId" = $1 ORDER BY id',
        [parcelId],
      )
    ).rows.map(({ recordedAt }) => recordedAt.toISOString());

  beforeAll(async () => {
    client = await connectTo(await createDatabase(DATABASE_NAME));
    await client.query(TABLES);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it('takes the event that told each end, and the id only where no event is left', async () => {
    const [worked, corrected, untold] = [1, 2, 3];
    await end(idMadeAt(ROW_MADE), worked);
    await event(worked, EARLIER, { businessId: 8 });
    await event(worked, EARLIER, { kind: 'note' });
    await event(worked, EARLIER, { status: 'in-transit' });
    await event(worked, EARLIER, { source: 'staff' });
    await event(worked, EARLIER, { occurredAt: '2026-12-29T10:00:00.000Z' });
    await event(worked, TOLD);
    await event(worked, TOLD_AGAIN);
    await end(idMadeAt(ROW_MADE), corrected);
    await client.query('INSERT INTO "parcel_end_correction" VALUES (900, 7, $1)', [CORRECTED]);
    await end(idMadeAt(MADE_AFTER), corrected, 900);
    await event(corrected, TOLD);
    await event(corrected, TOLD_AGAIN);
    await end(idMadeAt(ROW_MADE), untold);

    await new ParcelEndRecorded1800300000002().up(client as unknown as QueryRunner);

    expect(await recordedOf(worked)).toEqual([TOLD]);
    expect(await recordedOf(corrected)).toEqual([TOLD, TOLD_AGAIN]);
    expect(await recordedOf(untold)).toEqual([ROW_MADE]);
  });

  it('goes back only while every time can be read again', async () => {
    const migration = new ParcelEndRecorded1800300000002();
    const goBack = () => migration.down(client as unknown as QueryRunner);
    await client.query('DELETE FROM "parcel_event" WHERE "parcelId" = 1');

    await expect(goBack()).rejects.toThrow('Cannot revert ParcelEndRecorded1800300000002');
    expect(await recordedOf(1)).toEqual([TOLD]);

    await event(1, TOLD);
    await goBack();
    await expect(recordedOf(1)).rejects.toMatchObject({ code: '42703' });
  });
});
