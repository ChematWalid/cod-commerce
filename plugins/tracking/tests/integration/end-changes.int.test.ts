import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { endChangesSql, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { correctEndKit } from './correct-end-kit';

const suite = dispatchSuite(861, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...correctEndKit(suite, dispatching) };

const [BUSINESS, OTHER_BUSINESS, STORE, ORDER] = ['1', '9', '2', '5'];
const [FROM, BEFORE] = ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'];
const [ENDED, AGAIN, PROCESSED] = ['2026-12-10T10:00:00.000Z', '2026-12-15T10:00:00.000Z', '2026-12-20T10:00:00.000Z'];
const [IN_TIME, LATE, LATER] = ['2026-12-28T10:00:00.000Z', '2027-01-05T10:00:00.000Z', '2027-02-05T10:00:00.000Z'];
const DAY_MS = 86_400_000;
const RETURNS = `SELECT back.* FROM jsonb_to_recordset($4::jsonb)
  AS back ("storeId" bigint, "codOrderId" bigint, "processedAt" timestamptz)`;
const SQL = endChangesSql({ business: '$1', from: '$2', before: '$3', processedReturns: RETURNS });

interface Change {
  readonly kind: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly day: string;
  readonly recordedAt: Date;
}

interface Told {
  readonly endedAt: string;
  readonly recordedAt: string;
  readonly correctedAt?: string;
}

interface Given {
  readonly ends: readonly Told[];
  readonly processed?: readonly string[];
  readonly order?: object;
}

const endIdOf = (index: number): string => `7${String(index)}`;
const correctionIdOf = (index: number): string => `8${String(index)}`;

const rowsOf = ({ ends, order = {} }: Given, businessId: string = BUSINESS): GivenRows => {
  const ofParcel = { businessId, storeId: STORE, parcelId: '6' };
  return {
    cod_order: [{ businessId, storeId: STORE, id: ORDER, status: 'Shipped', statusSince: ENDED, ...order }],
    parcel_end: ends.map(({ endedAt, recordedAt }, index) => ({
      ...{ ...ofParcel, id: endIdOf(index), codOrderId: ORDER, endedAt, recordedAt },
      afterCorrectionId: index === 0 ? null : correctionIdOf(index - 1),
    })),
    parcel_end_correction: ends.flatMap(({ correctedAt }, index) =>
      correctedAt === undefined ? [] : [{ ...ofParcel, id: correctionIdOf(index), endId: endIdOf(index), correctedAt }],
    ),
  };
};

describe('ends of parcels that changed a past range', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.neither.capabilities, { manualStatus: true });
  });

  const sql = <T>(statement: string, parameters: readonly unknown[] = []) =>
    kit.api().sql<T>(statement, [...parameters]);
  const changesIn = (rows: GivenRows, processed: readonly string[] = []) => {
    const returns = processed.map((processedAt) => ({ storeId: STORE, codOrderId: ORDER, processedAt }));
    return overRows(sql)<Change>(SQL, [BUSINESS, FROM, BEFORE, JSON.stringify(returns)], rows);
  };
  const toldOf = async (given: Given): Promise<string[][]> =>
    (await changesIn(rowsOf(given), given.processed))
      .map(({ kind, day, recordedAt }) => [kind, day, recordedAt.toISOString()])
      .sort((left, right) => left.join().localeCompare(right.join()));

  const IN_RANGE: Told = { endedAt: ENDED, recordedAt: ENDED };
  const [END_DAY, AGAIN_DAY, RETURN_DAY] = ['2026-12-10', '2026-12-15', '2026-12-20'];
  const CORRECTED = ['end-corrected', END_DAY, LATE];

  it.each<[string, Given, string[][]]>([
    ['nothing when nothing changed', { ends: [IN_RANGE], processed: [PROCESSED] }, []],
    ['an end corrected later', { ends: [{ ...IN_RANGE, correctedAt: LATE }] }, [CORRECTED]],
    ['no correction made within the range', { ends: [{ ...IN_RANGE, correctedAt: IN_TIME }] }, []],
    [
      'an end corrected at the very end of the range',
      { ends: [{ ...IN_RANGE, correctedAt: BEFORE }] },
      [['end-corrected', END_DAY, BEFORE]],
    ],
    [
      'an end of the range that was told late',
      { ends: [{ endedAt: ENDED, recordedAt: LATE }] },
      [['end-told-late', END_DAY, LATE]],
    ],
    ['no end after the range', { ends: [{ endedAt: LATE, recordedAt: LATE }] }, []],
    [
      'an end at half past eleven at night in UTC on the next day',
      { ends: [{ endedAt: '2026-12-10T23:30:00.000Z', recordedAt: LATE }] },
      [['end-told-late', '2026-12-11', LATE]],
    ],
    [
      'a correction on each day a return of the order was processed',
      { ends: [{ ...IN_RANGE, correctedAt: LATE }], processed: [PROCESSED, PROCESSED, AGAIN, LATE] },
      [CORRECTED, ['end-corrected', AGAIN_DAY, LATE], ['end-corrected', RETURN_DAY, LATE]],
    ],
    [
      'a correction on the day of a return alone when the end was before the range',
      { ends: [{ endedAt: '2026-11-20T10:00:00.000Z', recordedAt: ENDED, correctedAt: LATE }], processed: [PROCESSED] },
      [['end-corrected', RETURN_DAY, LATE]],
    ],
    [
      'the end that was taken away and the one that came for it, and the return once',
      {
        ends: [
          { ...IN_RANGE, correctedAt: LATE },
          { endedAt: AGAIN, recordedAt: LATE },
        ],
        processed: [PROCESSED],
      },
      [CORRECTED, ['end-corrected', RETURN_DAY, LATE], ['end-told-late', AGAIN_DAY, LATE]],
    ],
    [
      'a second correction too',
      {
        ends: [
          { ...IN_RANGE, correctedAt: LATE },
          { endedAt: AGAIN, recordedAt: LATE, correctedAt: LATER },
        ],
      },
      [CORRECTED, ['end-corrected', AGAIN_DAY, LATER], ['end-told-late', AGAIN_DAY, LATE]],
    ],
    [
      'the return when the end came late after a correction within the range',
      {
        ends: [
          { ...IN_RANGE, correctedAt: IN_TIME },
          { endedAt: AGAIN, recordedAt: LATE },
        ],
        processed: [PROCESSED],
      },
      [
        ['end-told-late', AGAIN_DAY, LATE],
        ['end-told-late', RETURN_DAY, LATE],
      ],
    ],
    [
      'the day an order was marked Delivered by hand, when its parcel ended after the range',
      { ends: [{ endedAt: LATE, recordedAt: LATE }], order: { status: 'Delivered', statusSince: AGAIN } },
      [['end-told-late', AGAIN_DAY, LATE]],
    ],
  ])('tell %s', async (_case, given, changes) => {
    expect(await toldOf(given)).toEqual(changes);
  });

  it("are each business's own, also with the same rows", async () => {
    const given: Given = {
      ends: [
        { ...IN_RANGE, correctedAt: LATE },
        { endedAt: AGAIN, recordedAt: LATE },
      ],
    };
    const [ours, theirs] = [rowsOf(given), rowsOf(given, OTHER_BUSINESS)];
    const both = Object.fromEntries(
      Object.entries(ours).map(([table, rows]) => [table, [...rows, ...(theirs[table] ?? [])]]),
    );

    expect(await changesIn(theirs, [PROCESSED])).toEqual([]);
    expect(await changesIn(both, [PROCESSED])).toHaveLength(3);
  });

  it('are read from a real end that is told late and then corrected', async () => {
    const made = await kit.dispatched('neither');
    const rangeEnd = new Date();
    const occurredAt = new Date(rangeEnd.getTime() - 1);
    const byStaff = { source: 'staff', rawStatus: null, actorId: 1 } as const;
    expect(await kit.hear(made.parcelId, { status: 'delivered', occurredAt, ...byStaff })).toBe('applied');
    await kit.api().asOwner(suite.fixtures.a);
    const changes = async (business = suite.fixtures.a) =>
      (await sql<Change>(SQL, [business.businessId, new Date(rangeEnd.getTime() - DAY_MS), rangeEnd, '[]']))
        .filter(({ codOrderId }) => codOrderId === made.order.codOrderId)
        .map(({ kind, storeId }) => [kind, storeId]);
    const told = await changes();

    const answer = await kit.correct(made, 'on_the_way');

    expect(answer.status, answer.text).toBe(201);
    const { id: storeId } = suite.fixtures.a.stores[0];
    expect(told).toEqual([['end-told-late', storeId]]);
    expect(await changes()).toEqual([
      ['end-corrected', storeId],
      ['end-told-late', storeId],
    ]);
    expect(await changes(suite.fixtures.b)).toEqual([]);
  });
});
