import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { EndedParcels1799150000001 } from '../../src/migrations/1799150000001-ended-parcels';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_endedparcels_${String(process.pid)}`;
const BUSINESS_A = { businessId: '7600000000000000100', storeId: '7600000000000000101' };
const BUSINESS_B = { businessId: '7600000000000000200', storeId: '7600000000000000201' };
const EARLIER = new Date('2026-12-01T10:00:00Z');
const ENDED_AT = new Date('2026-12-02T10:00:00Z');
const HEARD_AT = new Date('2026-12-03T10:00:00Z');
const LATER = new Date('2026-12-04T10:00:00Z');
const NOT_NULL_VIOLATION = '23502';

type Business = typeof BUSINESS_A;
interface Heard {
  readonly id: string;
  readonly status: string | null;
  readonly source: 'carrier' | 'staff';
  readonly recordedAt: Date;
  readonly occurredAt?: Date;
  readonly kind?: 'status' | 'note';
  readonly rawStatus?: string;
  readonly actorId?: number;
}

const endingAs = (status: string, by: Partial<Heard> = {}): Heard => ({
  id: '7600000000000000502',
  status,
  source: 'carrier',
  recordedAt: HEARD_AT,
  occurredAt: ENDED_AT,
  ...by,
});

describe('the migration that records the end of parcels already ended', () => {
  let env: AppEnv;
  let client: Client;

  const rows = async (sql: string): Promise<Record<string, unknown>[]> =>
    (await client.query<Record<string, unknown>>(sql)).rows;
  const ends = () => rows('SELECT * FROM parcel_end ORDER BY "parcelId"');
  const orderEnds = async () => (await rows('SELECT "endId" FROM cod_order ORDER BY id')).map(({ endId }) => endId);

  const anOrder = (id: string, { businessId, storeId }: Business) =>
    client.query(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "status", "wilayaCode", "communeOns",
         "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal", "hasDiscount", "offerIds",
         "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince", "searchText",
         "buyerOrdersBefore", "appliedOffers")
       VALUES ($1, $2, $3, $4, 'Shipped', '16', 1601, 'home', '+213555000001', 'Buyer', 1, 9100, 0, false, '{}',
         'storefront', 'storefront', '{}', now(), now(), now(), 'buyer', 0, '[]')`,
      [id, businessId, storeId, Number(id)],
    );

  const aParcel = async (
    {
      orderId,
      trackingStatus,
      business = BUSINESS_A,
    }: { orderId: string; trackingStatus: string; business?: Business },
    history: readonly Heard[],
  ): Promise<string> => {
    const parcelId = `9${orderId}`;
    const { businessId, storeId } = business;
    await anOrder(orderId, business);
    await client.query(
      `INSERT INTO parcel ("id", "businessId", "storeId", "codOrderId", "orderId", "carrierAccountId", "batchId",
         "reference", "state", "openingAllowed", "createdAt", "stateAt", "trackingStatus")
       VALUES ($1, $2, $3, $4, $4, 1, 1, 'synthetic', 'dispatched', true, now(), now(), $5)`,
      [parcelId, businessId, storeId, orderId, trackingStatus],
    );
    for (const { id, status, source, recordedAt, occurredAt, kind, rawStatus, actorId } of history) {
      await client.query(
        `INSERT INTO parcel_event ("id", "businessId", "storeId", "parcelId", "codOrderId", "kind", "status",
           "rawStatus", "occurredAt", "recordedAt", "source", "actorId")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          ...[id, businessId, storeId, parcelId, orderId, kind ?? 'status', status, rawStatus ?? null],
          ...[occurredAt ?? recordedAt, recordedAt, source, actorId ?? null],
        ],
      );
    }
    return parcelId;
  };

  const migrate = async (): Promise<void> => {
    await runMigrations(buildVendureConfig(env, 'migrate'));
    resetConfig();
  };
  const runStep = () =>
    new EndedParcels1799150000001().up({ query: (sql: string) => client.query(sql) } as unknown as Parameters<
      EndedParcels1799150000001['up']
    >[0]);

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await migrate();
    await client.query('CREATE TABLE parcel_event_of_every_month PARTITION OF parcel_event DEFAULT');
  });
  beforeEach(async () => {
    await client.query('TRUNCATE parcel_end, parcel_event, parcel, cod_order CASCADE');
  });
  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  it.each([
    [
      'the carrier',
      { source: 'carrier', rawStatus: 'Livré' },
      { source: 'carrier', rawStatus: 'Livré', actorId: null },
    ],
    ['staff', { source: 'staff', actorId: 4 }, { source: 'staff', rawStatus: null, actorId: 4 }],
  ] as const)('records an end %s said once, with the id on its order', async (_who, by, said) => {
    const ending = endingAs('delivered', by);
    const parcelId = await aParcel({ orderId: '71', trackingStatus: 'delivered' }, [
      { id: '7600000000000000501', status: 'out-for-delivery', source: 'carrier', recordedAt: EARLIER },
      ending,
    ]);

    await runStep();
    await runStep();

    expect(await ends()).toEqual([
      {
        id: ending.id,
        ...BUSINESS_A,
        codOrderId: '71',
        parcelId,
        end: 'delivered',
        endedAt: ENDED_AT,
        stageBefore: 'out-for-delivery',
        ...said,
      },
    ]);
    expect(await orderEnds()).toEqual([ending.id]);
  });

  it('takes the report that ended it, not a note, a contradiction or a later agreement', async () => {
    const ending = endingAs('returned', { source: 'staff', actorId: 4 });
    await aParcel({ orderId: '72', trackingStatus: 'returned' }, [
      { id: '7600000000000000500', status: 'returned', source: 'carrier', recordedAt: EARLIER, kind: 'note' },
      { id: '7600000000000000501', status: null, source: 'carrier', recordedAt: EARLIER, rawStatus: 'Mystère' },
      ending,
      { id: '7600000000000000503', status: 'delivered', source: 'carrier', recordedAt: LATER },
      { id: '7600000000000000504', status: 'returned', source: 'carrier', recordedAt: LATER },
    ]);

    await runStep();

    expect(await ends()).toMatchObject([{ id: ending.id, end: 'returned', source: 'staff', stageBefore: null }]);
  });

  it('gives a parcel on its way none', async () => {
    await aParcel({ orderId: '73', trackingStatus: 'in-transit' }, [endingAs('in-transit')]);

    await runStep();

    expect(await ends()).toEqual([]);
    expect(await orderEnds()).toEqual([null]);
  });

  it('keeps the ends of two businesses apart', async () => {
    const ofA = endingAs('delivered', { id: '7600000000000000511' });
    const ofB = endingAs('returned', { id: '7600000000000000512' });
    await aParcel({ orderId: '74', trackingStatus: 'delivered' }, [ofA]);
    await aParcel({ orderId: '75', trackingStatus: 'returned', business: BUSINESS_B }, [ofB]);

    await runStep();

    expect(await ends()).toMatchObject([
      { id: ofA.id, ...BUSINESS_A, end: 'delivered' },
      { id: ofB.id, ...BUSINESS_B, end: 'returned' },
    ]);
    expect(await orderEnds()).toEqual([ofA.id, ofB.id]);
  });

  it('stops at an ended parcel whose history does not say who ended it', async () => {
    await aParcel({ orderId: '76', trackingStatus: 'delivered' }, []);

    await expect(runStep()).rejects.toMatchObject({ code: NOT_NULL_VIOLATION });
  });
});
