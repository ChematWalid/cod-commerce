import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { describe, expect, it } from 'vitest';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { sqlOf } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { acceptanceChangesSql } from '../../index';
import { orderActionsSuite } from './order-actions-kit';

const suite = orderActionsSuite(862, 'test-acceptance-changes', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});

const [BUSINESS, OTHER_BUSINESS, STORE, ORDER] = ['1', '9', '2', '5'];
const [FROM, BEFORE] = ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'];
const [ENDED, MARKED, PROCESSED] = ['2026-12-10T10:00:00.000Z', '2026-12-15T10:00:00.000Z', '2026-12-20T10:00:00.000Z'];
const [IN_TIME, LATE, LATER] = ['2026-12-28T10:00:00.000Z', '2027-01-05T10:00:00.000Z', '2027-02-05T10:00:00.000Z'];
const RETURNS = `SELECT back.* FROM jsonb_to_recordset($4::jsonb)
  AS back ("storeId" bigint, "codOrderId" bigint, "processedAt" timestamptz)`;
const SQL = acceptanceChangesSql({ business: '$1', from: '$2', before: '$3', processedReturns: RETURNS });
const DELIVERED = { status: 'Delivered', deliveredAt: ENDED };

interface Change {
  readonly kind: string;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly day: string;
  readonly recordedAt: Date;
}

interface Given {
  readonly order: object;
  readonly said: readonly string[];
  readonly kind?: string;
  readonly processed?: readonly string[];
}

const rowsOf = ({ order, said, kind = 'acceptance' }: Given, businessId: string = BUSINESS): GivenRows => {
  const scope = { businessId, storeId: STORE };
  return {
    cod_order: [{ ...scope, id: ORDER, statusSince: MARKED, ...order }],
    order_event: said.map((occurredAt, index) => ({
      ...{ ...scope, id: String(index + 1), codOrderId: ORDER, kind, actorKind: 'staff', occurredAt },
    })),
  };
};

describe('acceptances that changed a past range', () => {
  const changesIn = (rows: GivenRows, processed: readonly string[] = []) => {
    const returns = processed.map((processedAt) => ({ storeId: STORE, codOrderId: ORDER, processedAt }));
    return overRows(sqlOf(suite.app))<Change>(SQL, [BUSINESS, FROM, BEFORE, JSON.stringify(returns)], rows);
  };
  const toldOf = async (given: Given): Promise<string[][]> =>
    (await changesIn(rowsOf(given), given.processed))
      .map(({ day, recordedAt }) => [day, recordedAt.toISOString()])
      .sort((left, right) => left.join().localeCompare(right.join()));

  it.each<[string, Given, string[][]]>([
    ['one said later, on the day of the delivery', { order: DELIVERED, said: [LATE] }, [['2026-12-10', LATE]]],
    ['none said within the range', { order: DELIVERED, said: [IN_TIME], processed: [PROCESSED] }, []],
    ['one said at the very end of the range', { order: DELIVERED, said: [BEFORE] }, [['2026-12-10', BEFORE]]],
    [
      'each time it was said again',
      { order: DELIVERED, said: [IN_TIME, LATE, LATER] },
      [
        ['2026-12-10', LATE],
        ['2026-12-10', LATER],
      ],
    ],
    [
      'the cash of a parcel that came back, on the day it did',
      { order: { status: 'Returned', returnedAt: ENDED }, said: [LATE] },
      [['2026-12-10', LATE]],
    ],
    [
      'one of an order marked Delivered by hand, on the day it was marked',
      { order: { status: 'Delivered' }, said: [LATE] },
      [['2026-12-15', LATE]],
    ],
    [
      'one on each day a return of the order was processed',
      { order: DELIVERED, said: [LATE], processed: [PROCESSED, MARKED, LATE] },
      [
        ['2026-12-10', LATE],
        ['2026-12-15', LATE],
        ['2026-12-20', LATE],
      ],
    ],
    [
      'the day of a return alone when the delivery was before the range',
      { order: { status: 'Delivered', deliveredAt: '2026-11-20T10:00:00.000Z' }, said: [LATE], processed: [PROCESSED] },
      [['2026-12-20', LATE]],
    ],
    [
      'none of an order delivered after the range',
      { order: { status: 'Delivered', deliveredAt: LATE }, said: [LATE] },
      [],
    ],
    ['nothing else that happened to an order', { order: DELIVERED, said: [LATE], kind: 'edit' }, []],
  ])('tell %s', async (_case, given, changes) => {
    expect(await toldOf(given)).toEqual(changes);
  });

  it("are each business's own, also with the same rows", async () => {
    const given: Given = { order: DELIVERED, said: [LATE] };
    const [ours, theirs] = [rowsOf(given), rowsOf(given, OTHER_BUSINESS)];
    const both = Object.fromEntries(
      Object.entries(ours).map(([table, rows]) => [table, [...rows, ...(theirs[table] ?? [])]]),
    );

    expect(await changesIn(theirs)).toEqual([]);
    expect(await changesIn(both)).toMatchObject([{ kind: 'acceptance-changed', storeId: STORE, codOrderId: ORDER }]);
  });
});
