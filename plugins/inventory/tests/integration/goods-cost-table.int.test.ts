import { shareSql } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { sqlOf } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { goodsCostSql } from '../../index';
import {
  BEFORE,
  BUSINESS,
  ENDED_AT,
  FROM,
  type GoodsOrder,
  type GoodsReturn,
  lineOfItem,
  orderGoodsRows,
  OTHER_BUSINESS,
  PROCESSED_AT,
  together,
} from '../fakes/order-goods-rows';
import { orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(883);
const SQL = goodsCostSql({ business: '$1', from: '$2', before: '$3' });
const SHIRT = '7';
const COST = 900;

interface CostRow {
  readonly line: string;
  readonly itemId: string | null;
  readonly returnId: string | null;
  readonly day: string;
  readonly amount: string;
  readonly isUnknown: boolean;
}

type Told = [line: string, ofLine: number, amount: number];

const order = (change: Partial<GoodsOrder> = {}): GoodsOrder => ({
  ...{ lines: [{ variantId: SHIRT, quantity: 2 }], end: 'delivered', costs: { [SHIRT]: COST } },
  ...change,
});
const back = (went: GoodsReturn['went'][string], change: Partial<GoodsReturn> = {}): GoodsReturn => ({
  ...{ kind: 'after-delivery', units: [{ line: 1, quantity: 2 }], went: { [SHIRT]: went } },
  ...change,
});
const unsold = (went: GoodsReturn['went'][string], change: Partial<GoodsReturn> = {}): GoodsOrder =>
  order({ end: 'returned', returns: [back(went, { kind: 'undelivered', ...change })] });
const sold = (went: GoodsReturn['went'][string], change: Partial<GoodsReturn> = {}): GoodsOrder =>
  order({ returns: [back(went, change)] });

const ALONE_AND_PACKED = [
  { variantId: SHIRT, quantity: 1 },
  { variantId: SHIRT, quantity: 1, isPacked: true },
] as const;
const ONE_OF_EACH = [
  { line: 1, quantity: 1 },
  { line: 2, quantity: 1 },
] as const;

describe('what the goods of orders cost, from their rows', { timeout: TEST_TIMEOUT_MS }, () => {
  const rowsIn = (given: ReturnType<typeof orderGoodsRows>, from = FROM, before = BEFORE) =>
    overRows(sqlOf(suite.app))<CostRow>(SQL, [BUSINESS, from, before], given);
  const rowsOf = (...orders: readonly GoodsOrder[]): Promise<CostRow[]> => rowsIn(orderGoodsRows(orders));
  const toldOf = (rows: readonly CostRow[]): Told[] =>
    rows
      .map(({ line, itemId, amount }): Told => [line, lineOfItem(itemId ?? '0'), Number(amount)])
      .sort(([, line, amount], [, otherLine, otherAmount]) => line - otherLine || amount - otherAmount);
  const returnsOf = async (one: GoodsOrder): Promise<Told[]> =>
    toldOf((await rowsOf(one)).filter(({ returnId }) => returnId !== null));
  const costOf = async (one: GoodsOrder): Promise<number> =>
    (await rowsOf(one)).reduce((sum, { amount }) => sum - Number(amount), 0);

  it.each<[string, GoodsOrder, Told[]]>([
    ['two sold and restocked', sold({ restocked: 2 }), [['goods-cost', 1, 1_800]]],
    ['two sold, one restocked and one missing', sold({ restocked: 1, missing: 1 }), [['goods-cost', 1, 900]]],
    ['two sold, one restocked and one damaged', sold({ restocked: 1, damaged: 1 }), [['goods-cost', 1, 900]]],
    ['two sold, one restocked and one written off', sold({ restocked: 1, writtenOff: 1 }), [['goods-cost', 1, 900]]],
    ['two sold and damaged', sold({ damaged: 2 }), []],
    ['two sold and missing', sold({ missing: 2 }), []],
    [
      'two swapped in an exchange and restocked',
      sold({ restocked: 2 }, { kind: 'exchange' }),
      [['goods-cost', 1, 1_800]],
    ],
    ['two unsold and restocked', unsold({ restocked: 2 }), []],
    ['two unsold and missing', unsold({ missing: 2 }), []],
    ['two unsold, one damaged', unsold({ restocked: 1, damaged: 1 }), [['goods-lost', 1, -900]]],
    ['two unsold, one written off', unsold({ restocked: 1, writtenOff: 1 }), [['goods-lost', 1, -900]]],
    ['two unsold, one damaged and one written off', unsold({ damaged: 1, writtenOff: 1 }), [['goods-lost', 1, -1_800]]],
    ['a return undone since', sold({ restocked: 2 }, { state: 'reversed', reversedAt: PROCESSED_AT }), []],
    ['a return that is open', order({ returns: [back({}, { state: 'open', went: {} })] }), []],
    [
      'a sold and a refused one, both restocked',
      sold({ restocked: 2 }, { units: [{ line: 1, quantity: 2, refused: 1 }] }),
      [['goods-cost', 1, 900]],
    ],
    [
      'a sold and a refused one, both damaged',
      sold({ damaged: 2 }, { units: [{ line: 1, quantity: 2, refused: 1 }] }),
      [['goods-lost', 1, -900]],
    ],
    [
      'a sold and a refused one, both missing',
      sold({ missing: 2 }, { units: [{ line: 1, quantity: 2, refused: 1 }] }),
      [],
    ],
    [
      'goods back in stock of an order marked Delivered afterwards',
      { ...unsold({ restocked: 2 }), end: 'marked-delivered' },
      [['goods-cost', 1, 1_800]],
    ],
  ])('a return of %s', async (_case, one, told) => {
    expect(await returnsOf(one)).toEqual(told);
  });

  it.each<[string, GoodsReturn['went'][string], Told[]]>([
    ['restocked', { restocked: 1 }, []],
    ['damaged', { damaged: 1 }, [['goods-lost', 1, -900]]],
    ['missing', { missing: 1 }, []],
  ])('a unit the buyer refused, %s', async (_case, went, told) => {
    const refused = back(went, { kind: 'refused', units: [{ line: 1, quantity: 1 }] });
    const one = order({ lines: [{ variantId: SHIRT, quantity: 2, accepted: 1 }], returns: [refused] });

    expect(await returnsOf(one)).toEqual(told);
    expect(await costOf(one)).toBe(told.length === 0 ? 900 : 1_800);
  });

  it('two returns of one variant each take back their own unit', async () => {
    const half = { units: [{ line: 1, quantity: 1 }] };
    const one = order({ returns: [back({ restocked: 1 }, half), back({ damaged: 1 }, half)] });

    expect(await returnsOf(one)).toEqual([['goods-cost', 1, 900]]);
    expect(await costOf(one)).toBe(900);
  });

  it.each<[string, Partial<GoodsOrder>, Told[]]>([
    [
      'by their sold units, to the last dinar',
      { costs: { [SHIRT]: 901 }, returns: [back({ restocked: 1, damaged: 1 }, { units: ONE_OF_EACH })] },
      [
        ['goods-cost', 1, 450],
        ['goods-cost', 2, 451],
      ],
    ],
    [
      'to the line whose unit was not sold',
      { returns: [back({ damaged: 2 }, { units: [ONE_OF_EACH[0], { line: 2, quantity: 1, refused: 1 }] })] },
      [['goods-lost', 2, -900]],
    ],
  ])('a variant alone and in a pack shares a return %s', async (_case, change, told) => {
    expect(await returnsOf(order({ lines: ALONE_AND_PACKED, ...change }))).toEqual(told);
  });

  it.each<[string, Partial<GoodsOrder>, number]>([
    ['delivered', {}, 1_800],
    ['marked Delivered without a parcel', { end: 'marked-delivered' }, 1_800],
    ['delivered though it was cancelled', { isCancelled: true }, 1_800],
    ['kept in part', { lines: [{ variantId: SHIRT, quantity: 2, accepted: 1 }] }, 900],
    ['kept not at all', { lines: [{ variantId: SHIRT, quantity: 2, accepted: 0 }] }, 0],
    ['on its way', { end: 'away' }, 0],
    ['come back', { end: 'returned' }, 0],
  ])('an order %s', async (_case, change, cost) => {
    expect(await costOf(order(change))).toBe(cost);
  });

  it.each<[string, Partial<GoodsOrder>, number]>([
    ['whole', {}, 1_800],
    ['after its order was cancelled', { isCancelled: true }, 1_800],
    ['before the stock books, its price filled in', { hasNoMoves: true, outQty: 2 }, 1_800],
    ['before the stock books, after a return that was undone', { hasNoMoves: true, outQty: 0 }, 1_800],
    [
      'before the stock books, and a return brought one back',
      { hasNoMoves: true, outQty: 0, returns: [back({ restocked: 1, missing: 1 }, { kind: 'undelivered' })] },
      900,
    ],
    ['before inventory heard of it', { hasNoGoodsOut: true }, 1_800],
    ['and names no fulfilment', { hasNoFulfilment: true }, 1_800],
    [
      'and a return that stands brought one back',
      { returns: [back({ restocked: 1, missing: 1 }, { kind: 'undelivered' })] },
      900,
    ],
    [
      'and its return was undone',
      { returns: [back({ restocked: 2 }, { state: 'reversed', reversedAt: PROCESSED_AT })] },
      1_800,
    ],
  ])('a parcel lost %s', async (_case, change, cost) => {
    const rows = await rowsOf(order({ end: 'lost', ...change }));

    expect(rows.map(({ line, amount, isUnknown }) => [line, Number(amount), isUnknown])).toEqual([
      ['goods-lost', -cost, false],
    ]);
  });

  it('a lost order on no record knows the cost of the product whose price was filled in, and not of the other', async () => {
    const lines = [
      { variantId: SHIRT, quantity: 2 },
      { variantId: '8', quantity: 1 },
    ];
    const rows = await rowsOf(order({ end: 'lost', lines, hasNoMoves: true, outQty: 0 }));

    expect(rows.map(({ itemId, amount, isUnknown }) => [lineOfItem(itemId ?? '0'), amount, isUnknown]).sort()).toEqual([
      [1, '-1800', false],
      [2, '0', true],
    ]);
  });

  it('a lost parcel with a variant on two lines shares its cost by their units', async () => {
    const lines = [
      { variantId: SHIRT, quantity: 2 },
      { variantId: SHIRT, quantity: 1, isPacked: true },
    ];

    expect(toldOf(await rowsOf(order({ end: 'lost', lines })))).toEqual([
      ['goods-lost', 1, -1_800],
      ['goods-lost', 2, -900],
    ]);
  });

  it.each<[string, GoodsOrder]>([
    ['kept', order({ costs: { [SHIRT]: null } })],
    ['kept without a record of what left', order({ hasNoGoodsOut: true })],
    ['lost', order({ end: 'lost', costs: { [SHIRT]: null } })],
    ['lost without any record of them', order({ end: 'lost', hasNoMoves: true, hasNoGoodsOut: true })],
    ['damaged', { ...unsold({ damaged: 2 }), costs: { [SHIRT]: null } }],
  ])('goods %s whose price nobody knows cost 0, and say so', async (_case, one) => {
    expect((await rowsOf(one)).map(({ amount, isUnknown }) => [amount, isUnknown])).toEqual([['0', true]]);
  });

  it('counts each thing on the day it happened, and nothing outside the range', async () => {
    const given = orderGoodsRows([sold({ restocked: 2 }), order({ end: 'lost' })]);
    const between = '2026-12-15T00:00:00.000Z';

    const [before, after] = [await rowsIn(given, FROM, between), await rowsIn(given, between, BEFORE)];

    expect(before.map(({ line, day }) => [line, day])).toEqual([
      ['goods-cost', ENDED_AT.slice(0, 10)],
      ['goods-lost', ENDED_AT.slice(0, 10)],
    ]);
    expect(after.map(({ line, day, amount }) => [line, day, amount])).toEqual([
      ['goods-cost', PROCESSED_AT.slice(0, 10), '1800'],
    ]);
  });

  it("holds nothing of another business's, also with the same rows", async () => {
    const orders = [sold({ restocked: 1, missing: 1 }), unsold({ damaged: 2 }), order({ end: 'lost' })];
    const ours = orderGoodsRows(orders);
    const theirs = orderGoodsRows(
      orders.map((one) => ({ ...one, costs: { [SHIRT]: 5 } })),
      OTHER_BUSINESS,
    );

    const [alone, both] = [await rowsIn(ours), await rowsIn(together(ours, theirs))];

    expect(alone).toHaveLength(4);
    expect(toldOf(both)).toEqual(toldOf(alone));
  });
});

describe('an amount shared by weight', { timeout: TEST_TIMEOUT_MS }, () => {
  const share = shareSql({ amount: 'part.amount', weight: 'part.weight', among: 'part.owner', by: 'part.id' });
  const shared = async (amount: number, weights: readonly number[]): Promise<number[]> => {
    const rows = weights.map((weight, id) => ({ id, weight, amount, owner: 1 }));
    const other = { id: 1, weight: 5, amount: 77, owner: 2 };
    const answers = await sqlOf(suite.app)<{ share: string; owner: number }>(
      `SELECT ${share} AS share, part.owner FROM jsonb_to_recordset($1::jsonb)
         AS part (id int, weight bigint, amount bigint, owner int) ORDER BY part.owner, part.id`,
      [JSON.stringify([...rows, other])],
    );
    expect(answers.at(-1)).toEqual({ share: '77', owner: 2 });
    return answers.slice(0, -1).map((answer) => Number(answer.share));
  };

  it.each([
    [100, [1, 1, 1], [33, 33, 34]],
    [-100, [1, 1, 1], [-33, -33, -34]],
    [301, [1, 1], [150, 151]],
    [90, [2_000, 1_000], [60, 30]],
    [5, [0, 3, 0], [0, 5, 0]],
    [2_000_000_000, [2_000_000_000, 1], [1_999_999_999, 1]],
  ])('gives %i over %j as %j', async (amount, weights, parts) => {
    expect(await shared(amount, weights)).toEqual(parts);
  });
});
