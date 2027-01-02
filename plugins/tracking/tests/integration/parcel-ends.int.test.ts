import { OutboxService } from '@cod/plugin-platform-outbox';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { ParcelEndBackfill } from '../../infrastructure/parcel-end-backfill';
import { ParcelEndEntity } from '../../infrastructure/parcel-end.entity';
import { ParcelEndRepository } from '../../infrastructure/parcel-end.repository';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { type EndedParcel, parcelEndsKit } from './parcel-ends-kit';

const suite = dispatchSuite(1014, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { dispatched, hear, endsOf, orderEndOf, heardEndsOf, atOnce, endedByOldVersion } = parcelEndsKit(suite, kit);
type Made = EndedParcel;

describe('the recorded end of a parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.neither.capabilities, { manualStatus: true });
  });

  it.each([
    ['delivered', 'carrier', 'finds', { rawStatus: 'Terminé', actorId: null }],
    ['returned', 'carrier', 'finds', { rawStatus: 'Terminé', actorId: null }],
    ['delivered', 'staff', 'neither', { rawStatus: null, actorId: 1 }],
    ['returned', 'staff', 'neither', { rawStatus: null, actorId: 1 }],
  ] as const)('an end gets one row and its event names it: %s by %s', async (status, source, kind, said) => {
    const made = await dispatched(kind);
    const { order, parcelId } = made;
    await hear(parcelId, {});
    const occurredAt = new Date();

    const outcomes = [
      await hear(parcelId, { status, source, occurredAt, ...said }),
      await hear(parcelId, { status, source: 'carrier', eventKey: 'told again', rawStatus: 'Terminé' }),
    ];

    expect(outcomes).toEqual(['applied', 'after-terminal']);
    const [end, ...others] = await endsOf(parcelId);
    expect(others).toEqual([]);
    expect(end).toEqual({
      id: expect.any(String) as string,
      businessId: suite.fixtures.a.businessId,
      storeId: order.storeId,
      codOrderId: order.codOrderId,
      parcelId,
      end: status,
      endedAt: occurredAt,
      recordedAt: expect.any(Date) as Date,
      source,
      stageBefore: 'in-transit',
      reason: null,
      afterCorrectionId: null,
      ...said,
    });
    expect(await heardEndsOf(made)).toEqual([
      ['in-transit', null],
      [status, end?.['id']],
    ]);
    expect(await orderEndOf(made)).toBe(end?.['id']);
  });

  it('keeps the day the carrier dates an end, and the day it told it', async () => {
    const { parcelId } = await dispatched();
    const occurredAt = new Date(Date.now() - 1_000);

    await hear(parcelId, { status: 'delivered', occurredAt });

    const [told] = await kit
      .api()
      .sql<{ recordedAt: Date }>(
        `SELECT "recordedAt" FROM parcel_event WHERE "parcelId" = $1 AND status = 'delivered'`,
        [parcelId],
      );
    const [end] = await endsOf(parcelId);
    expect(end).toMatchObject({ endedAt: occurredAt, recordedAt: told?.recordedAt });
    expect(told?.recordedAt.getTime()).toBeGreaterThan(occurredAt.getTime());
  });

  it('a parcel on its way has no end', async () => {
    const made = await dispatched();

    await hear(made.parcelId, { status: 'out-for-delivery' });

    expect(await endsOf(made.parcelId)).toEqual([]);
    expect(await heardEndsOf(made)).toEqual([['out-for-delivery', null]]);
    expect(await orderEndOf(made)).toBeNull();
  });

  it.each([
    ['the same event', ['one', 'one'], ['applied', 'duplicate']],
    ['two events', ['one', 'two'], ['after-terminal', 'applied']],
  ] as const)('%s heard twice at once record one end', async (_name, keys, outcomes) => {
    const made = await dispatched();

    const heard = await atOnce(
      made,
      keys.map((eventKey) => () => hear(made.parcelId, { status: 'delivered', eventKey })),
    );

    expect([...heard].sort()).toEqual(outcomes);
    const ends = await endsOf(made.parcelId);
    expect(ends).toHaveLength(1);
    expect(await heardEndsOf(made)).toEqual([['delivered', ends[0]?.['id']]]);
    expect(await orderEndOf(made)).toBe(ends[0]?.['id']);
  });

  it('is rolled back with its event, and recorded once by the retry', async () => {
    const made = await dispatched();
    vi.spyOn(suite.app.get(OutboxService), 'add').mockRejectedValueOnce(new Error('outbox down'));

    await expect(hear(made.parcelId, { status: 'delivered' })).rejects.toThrow('outbox down');
    const afterFailure = [await endsOf(made.parcelId), await orderEndOf(made)];
    await hear(made.parcelId, { status: 'delivered' });

    expect(afterFailure).toEqual([[], null]);
    expect(await endsOf(made.parcelId)).toHaveLength(1);
  });
});

describe('a parcel ended by a version without recorded ends', { timeout: TEST_TIMEOUT_MS }, () => {
  const markStaffEnd = ({ parcelId }: Made) =>
    kit.api().sql(`UPDATE parcel_event SET source = 'staff' WHERE "parcelId" = $1`, [parcelId]);
  const backfill = () => suite.app.get(ParcelEndBackfill).run();
  const contradict = ({ parcelId }: Made) => hear(parcelId, { status: 'returned' });
  const expectOneEnd = async (made: Made) => {
    const ends = await endsOf(made.parcelId);
    expect(ends).toMatchObject([{ end: 'delivered', stageBefore: 'to-desk', codOrderId: made.order.codOrderId }]);
    expect(await orderEndOf(made)).toBe(ends[0]?.['id']);
  };

  const expectCorrected = async (made: Made) => {
    const ends = await endsOf(made.parcelId);
    expect(ends).toMatchObject([
      { end: 'delivered', source: 'staff', stageBefore: 'to-desk' },
      { end: 'returned', source: 'carrier', stageBefore: 'to-desk' },
    ]);
    expect(await orderEndOf(made)).toBe(ends[1]?.['id']);
  };

  it('is contradicted: its end is recorded on the spot, and corrected when staff said it', async () => {
    const made = await endedByOldVersion();
    await markStaffEnd(made);

    expect(await contradict(made)).toBe('corrected');

    await expectCorrected(made);
  });

  it('gets one end however often the backfill runs', async () => {
    const made = await endedByOldVersion();

    await backfill();
    const [first] = await endsOf(made.parcelId);
    await backfill();

    await expectOneEnd(made);
    expect(await endsOf(made.parcelId)).toEqual([first]);
  });

  it('gets one end when the backfill and the contradiction arrive at once', async () => {
    const made = await endedByOldVersion();
    await markStaffEnd(made);

    await atOnce<unknown>(made, [backfill, () => contradict(made)]);

    await expectCorrected(made);
  });

  it('does not stop the others when it cannot be recorded, and is recorded by the next run', async () => {
    const [broken, fine] = [await endedByOldVersion(), await endedByOldVersion()];
    const ends = suite.app.get(ParcelEndRepository);
    const record = ends.record.bind(ends);
    const failing = vi
      .spyOn(ends, 'record')
      .mockImplementation((tx, end) =>
        end.parcelId === broken.parcelId ? Promise.reject(new Error('synthetic')) : record(tx, end),
      );

    await expect(backfill()).rejects.toThrow('The ends of 1 parcels could not be recorded');
    const afterFailure = await endsOf(broken.parcelId);
    await expectOneEnd(fine);
    failing.mockRestore();
    await backfill();

    expect(afterFailure).toEqual([]);
    await expectOneEnd(broken);
  });

  it('is passed over when its history tells no end, and the next parcel gets its own', async () => {
    const untold = await endedByOldVersion();
    await kit.api().sql('DELETE FROM parcel_event WHERE "parcelId" = $1', [untold.parcelId]);
    const told = await endedByOldVersion();

    await backfill();

    expect(await endsOf(untold.parcelId)).toEqual([]);
    expect(await orderEndOf(untold)).toBeNull();
    await expectOneEnd(told);
  });

  it('says when its end was told, however much later its row is made', async () => {
    const made = await endedByOldVersion();
    const told = new Date(Date.now() - 1_000);
    await kit
      .api()
      .sql(
        `UPDATE parcel_event SET "recordedAt" = $2, "occurredAt" = $2 WHERE "parcelId" = $1 AND status = 'delivered'`,
        [made.parcelId, told],
      );

    await backfill();

    expect(await endsOf(made.parcelId)).toMatchObject([{ endedAt: told, recordedAt: told }]);
  });

  it('keeps its business', async () => {
    const made = await endedByOldVersion();

    await backfill();

    expect(await endsOf(made.parcelId)).toMatchObject([{ businessId: suite.fixtures.a.businessId }]);
    const { b } = suite.fixtures;
    const ofB = suite.app.get(ParcelEndRepository).presentOf(await kit.api().scopeOf(b), made.parcelId);
    expect(await ofB).toBeNull();
  });
});

describe('the ends of two businesses', { timeout: TEST_TIMEOUT_MS }, () => {
  const refusedWith = (code: string) => ({ driverError: { code } });
  const insertEnd = async (business: BusinessFixture, row: object) =>
    suite.app
      .get(TenantRepositoryFactory)
      .for(ParcelEndEntity)
      .insert(await kit.api().scopeOf(business), {
        id: suite.app.get<SnowflakeIdGeneratorPort>(SNOWFLAKE_ID_GENERATOR).next(),
        end: 'delivered',
        endedAt: new Date(),
        source: 'carrier',
        stageBefore: 'to-desk',
        ...row,
      });
  const rowFor = ({ order, parcelId }: Made) => ({ parcelId, storeId: order.storeId, codOrderId: order.codOrderId });

  it('business B neither ends a parcel of A nor reads its end', async () => {
    const made = await dispatched();
    const { a, b } = suite.fixtures;

    const foreign = await hear(made.parcelId, { status: 'delivered' }, b);
    const untouched = await endsOf(made.parcelId);
    await hear(made.parcelId, { status: 'delivered' });

    expect([foreign, untouched]).toEqual(['not-found', []]);
    const ends = suite.app.get(ParcelEndRepository);
    expect(await ends.presentOf(await kit.api().scopeOf(b), made.parcelId)).toBeNull();
    expect(await ends.presentOf(await kit.api().scopeOf(a), made.parcelId)).toMatchObject({ source: 'carrier' });
  });

  it("the database refuses an end of B's on A's parcel, and one on another order", async () => {
    const made = await dispatched();
    const other = await dispatched();
    const { a, b } = suite.fixtures;

    await expect(insertEnd(b, rowFor(made))).rejects.toMatchObject(refusedWith('23503'));
    await expect(insertEnd(a, { ...rowFor(made), codOrderId: other.order.codOrderId })).rejects.toMatchObject(
      refusedWith('23503'),
    );
  });

  it('the database refuses a second end, a stage that is no end and a source that cannot end one', async () => {
    const made = await dispatched();
    const { a } = suite.fixtures;

    await expect(insertEnd(a, { ...rowFor(made), end: 'returning' })).rejects.toMatchObject(refusedWith('23514'));
    await expect(insertEnd(a, { ...rowFor(made), source: 'system' })).rejects.toMatchObject(refusedWith('23514'));
    await insertEnd(a, rowFor(made));
    await expect(insertEnd(a, rowFor(made))).rejects.toMatchObject(refusedWith('23505'));
  });
});
