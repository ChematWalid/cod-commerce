import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { stockChangesSql } from '../../index';
import {
  BEFORE,
  BUSINESS,
  FROM,
  type GoodsOrder,
  type GoodsReturn,
  orderGoodsRows,
  OTHER_BUSINESS,
  returnIdOf,
  STORE,
  together,
} from '../fakes/order-goods-rows';
import { missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(886);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };

const SQL = stockChangesSql({ business: '$1', from: '$2', before: '$3' });
const [IN_TIME, LATE] = ['2026-12-28T10:00:00.000Z', '2027-01-05T10:00:00.000Z'];
const [ENDED_DAY, PROCESSED_DAY] = ['2026-12-10', '2026-12-20'];
const SHIRT = '7';
const DAY_MS = 86_400_000;

interface Change {
  readonly kind: string;
  readonly storeId: string;
  readonly day: string;
  readonly recordedAt: Date;
  readonly codOrderId: string;
}

const order = (change: Partial<GoodsOrder> = {}): GoodsOrder => ({
  ...{ lines: [{ variantId: SHIRT, quantity: 2 }], end: 'delivered', costs: { [SHIRT]: 900 } },
  ...change,
});
const back = (change: Partial<GoodsReturn> = {}): GoodsReturn => ({
  ...{ kind: 'after-delivery', units: [{ line: 1, quantity: 1 }], went: { [SHIRT]: { restocked: 1 } } },
  ...change,
});
const undoneAt = (reversedAt: string): GoodsReturn => back({ state: 'reversed', reversedAt });

describe('what changed the cost of goods after its range ended', { timeout: TEST_TIMEOUT_MS }, () => {
  const changesIn = (given: GivenRows) => overRows(kit.sql)<Change>(SQL, [BUSINESS, FROM, BEFORE], given);
  const settledIn = (one: GoodsOrder, settledAt: string, businessId: string = BUSINESS): GivenRows => ({
    ...orderGoodsRows([one], businessId),
    missing_settlement: [
      { businessId, storeId: STORE, id: '1', returnId: returnIdOf('1'), variantId: SHIRT, settledAt },
    ],
  });
  const told = async (one: GoodsOrder, settledAt = IN_TIME): Promise<[string, string, string][]> =>
    (await changesIn(settledIn(one, settledAt)))
      .map(({ kind, day, recordedAt }): [string, string, string] => [kind, day, recordedAt.toISOString()])
      .sort(([, left], [, right]) => left.localeCompare(right));

  const REVERSED = ['return-reversed', PROCESSED_DAY, LATE];
  it.each<[string, GoodsOrder, string, string[][]]>([
    ['a return undone later', order({ returns: [undoneAt(LATE)] }), IN_TIME, [REVERSED]],
    ['two returns undone at once', order({ returns: [undoneAt(LATE), undoneAt(LATE)] }), IN_TIME, [REVERSED, REVERSED]],
    ['a return undone within the range', order({ returns: [undoneAt(IN_TIME)] }), IN_TIME, []],
    ['a return that stands', order({ returns: [back()] }), IN_TIME, []],
    ['missing units settled later', order({ returns: [back()] }), LATE, [['missing-settled', PROCESSED_DAY, LATE]]],
    ['missing units settled later, of a return undone since', order({ returns: [undoneAt(LATE)] }), LATE, [REVERSED]],
    [
      'a price filled in later, on each day it is counted',
      order({ filledAt: LATE, returns: [back()] }),
      IN_TIME,
      [
        ['cost-filled', ENDED_DAY, LATE],
        ['cost-filled', PROCESSED_DAY, LATE],
      ],
    ],
    [
      'a price filled in later, once for two lines',
      order({
        filledAt: LATE,
        lines: [
          { variantId: SHIRT, quantity: 2 },
          { variantId: SHIRT, quantity: 1 },
        ],
      }),
      IN_TIME,
      [['cost-filled', ENDED_DAY, LATE]],
    ],
    [
      'a price filled in later, of a lost parcel',
      order({ filledAt: LATE, end: 'lost' }),
      IN_TIME,
      [['cost-filled', ENDED_DAY, LATE]],
    ],
    ['a price filled in later, of goods that cost nothing', order({ filledAt: LATE, end: 'returned' }), IN_TIME, []],
    ['a price filled in within the range', order({ filledAt: IN_TIME }), IN_TIME, []],
  ])('tells of %s', async (_case, one, settledAt, changes) => {
    expect(await told(one, settledAt)).toEqual(changes);
  });

  it('tells nothing of a return that was processed outside the range', async () => {
    const processedAt = '2027-01-03T10:00:00.000Z';

    expect(await told(order({ returns: [{ ...undoneAt(LATE), processedAt }, back({ processedAt })] }), LATE)).toEqual(
      [],
    );
  });

  it("tells nothing of another business's, also with the same rows", async () => {
    const one = order({ filledAt: LATE, returns: [back()] });
    const [ours, theirs] = [settledIn(one, LATE), settledIn(one, LATE, OTHER_BUSINESS)];
    const quiet = settledIn(order({ returns: [back()] }), IN_TIME);

    expect(await changesIn(together(ours, theirs))).toHaveLength((await changesIn(ours)).length);
    expect(await changesIn(together(quiet, theirs))).toEqual([]);
  });

  it('follows real goods: units written off after the range, then the return undone', async () => {
    await kit.stock.asOwnerOf(kit.a());
    const { id, order: returned, returnId } = await kit.missingAfter('Settled after the range');
    const ended = new Date();
    const changes = async (business = kit.a()) =>
      (await kit.sql<Change>(SQL, [business.businessId, new Date(ended.getTime() - DAY_MS), ended]))
        .filter(({ codOrderId }) => codOrderId === returned.codOrderId)
        .map(({ kind, storeId }) => [kind, storeId]);
    const before = await changes();

    await kit.settled(id, { outcome: 'written-off', quantity: 2 });
    const settled = [await changes(), await changes(kit.b())];
    await kit.correctEnd(returned, 'on_the_way', { reverseReturnIds: [returnId] });

    expect([before, ...settled]).toEqual([[], [['missing-settled', returned.storeId]], []]);
    expect(await changes()).toEqual([['return-reversed', returned.storeId]]);
  });
});
