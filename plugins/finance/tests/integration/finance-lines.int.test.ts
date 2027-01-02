import type { ProfitLineKey, ProfitSplit } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { financeLinesSql } from '../../index';
import {
  BEFORE,
  BUSINESS,
  DAY,
  FROM,
  type GivenCollection,
  type GivenDue,
  type GivenMoney,
  LATE,
  moneyRows,
  OTHER_BUSINESS,
  OTHER_STORE,
  STORE,
  together,
} from '../fakes/money-rows';
import { financeKit } from './finance-kit';

const kit = financeKit(1008);
const SQL = financeLinesSql({ business: '$1', from: '$2', before: '$3' });
const [ORDER, SECOND_ORDER, RETURN] = ['5', '6', '8'];

interface Line {
  readonly line: ProfitLineKey;
  readonly storeId: string | null;
  readonly codOrderId: string | null;
  readonly returnId: string | null;
  readonly productId: string | null;
  readonly day: string;
  readonly amount: string;
  readonly splitBy: ProfitSplit | null;
  readonly isUnknown: boolean;
}

type Told = readonly [ProfitLineKey, string | null, string | null, number, ProfitSplit | null];

describe('what carriers and buyers did to the profit', () => {
  const linesIn = (given: GivenRows, [from, before]: readonly string[] = [FROM, BEFORE]) =>
    overRows(kit.sql)<Line>(SQL, [BUSINESS, from, before], given);
  const told = async (money: GivenMoney): Promise<Told[]> => {
    const lines = await linesIn(moneyRows(money));
    expect(new Set(lines.map(({ day }) => day)).size, 'all on one day').toBeLessThanOrEqual(1);
    expect(lines.filter(({ day }) => day !== DAY)).toEqual([]);
    return lines
      .map(({ line, storeId, codOrderId, amount, splitBy }): Told => [
        line,
        storeId,
        codOrderId,
        Number(amount),
        splitBy,
      ])
      .sort((one, other) => one.join().localeCompare(other.join()));
  };
  const FEES = ['carrier-delivery-fees', 'ordered'] as const;
  const fee = (order: string | null, amount: number, store: string | null = STORE): Told => [
    ...([FEES[0], store, order, amount, FEES[1]] as const),
  ];
  const unpaid = (order: string, amount: number): Told => ['unpaid-cash', STORE, order, amount, 'accepted'];

  const FIRST = { order: ORDER, amount: 3_500 };
  const TWO = [FIRST, { order: SECOND_ORDER, amount: 4_000, store: OTHER_STORE }];
  it.each<[string, GivenCollection, readonly Told[]]>([
    [
      'the fees it kept, shared equally over the orders paid, to the last dinar',
      { differences: { 'delivery-fees': -301 }, covered: TWO },
      [fee(ORDER, -150), fee(SECOND_ORDER, -151, OTHER_STORE)],
    ],
    [
      'its fees over the orders it still covers, and a parcel it never paid once',
      {
        differences: { 'delivery-fees': -300, 'missing-parcels': -4_000 },
        covered: [FIRST, { order: SECOND_ORDER, amount: 4_000, isUnpaid: true }],
      },
      [fee(ORDER, -300), unpaid(SECOND_ORDER, -4_000)],
    ],
    [
      'its fees on the business when it covers no paid order any more',
      { differences: { 'delivery-fees': -300 }, covered: [{ ...FIRST, releasedAt: LATE }] },
      [fee(null, -300, null)],
    ],
    [
      'other money it kept or added, on the business',
      { differences: { other: 40, 'before-tracking': 900 }, covered: TWO },
      [['unpaid-cash', null, null, 40, null]],
    ],
    [
      'nothing for a parcel never paid whose delivery never was',
      { differences: { 'missing-parcels': -3_500 }, covered: [{ ...FIRST, isUnpaid: true, releasedAt: LATE }] },
      [],
    ],
    [
      'the payout of a delivery that never was, left with you',
      { covered: [{ ...FIRST, releasedAt: LATE }], leftWithYou: { owed: 3_500, corrections: [-3_000, -500] } },
      [unpaid(ORDER, 3_000), unpaid(ORDER, 500)],
    ],
    ['nothing for a payout that is owed back', { leftWithYou: { owed: 3_500, corrections: [] }, covered: TWO }, []],
    [
      'nothing once it is undone',
      {
        ...{ undoneAt: LATE, leftWithYou: { owed: 3_500, corrections: [-3_500] } },
        ...{ differences: { 'delivery-fees': -300, other: -40, 'missing-parcels': -4_000 } },
        covered: [...TWO, { order: '7', amount: 4_000, isUnpaid: true }],
      },
      [],
    ],
  ])('a payout tells %s', async (_case, collection, lines) => {
    expect(await told({ collections: [collection] })).toEqual(lines);
  });

  it('a payout received on 31 January and typed in on 1 February counts in January, and on no day once undone (issue 894)', async () => {
    const [january, february] = [
      ['2026-12-31T23:00:00.000Z', '2027-01-31T23:00:00.000Z'],
      ['2027-01-31T23:00:00.000Z', '2027-02-28T23:00:00.000Z'],
    ];
    const typedLater = {
      ...{ at: '2027-01-31T09:00:00.000Z', createdAt: '2027-02-01T09:00:00.000Z' },
      ...{ differences: { 'delivery-fees': -300, other: -40, 'missing-parcels': -4_000 } },
      covered: [FIRST, { order: SECOND_ORDER, amount: 4_000, isUnpaid: true }],
    };
    const linesOf = async (collection: GivenCollection, range: string[]) =>
      (await linesIn(moneyRows({ collections: [collection] }), range)).map(({ day, amount }) => [day, Number(amount)]);
    const undone = { ...typedLater, undoneAt: '2027-02-02T09:00:00.000Z' };

    expect(await linesOf(typedLater, january)).toEqual([
      ['2027-01-31', -300],
      ['2027-01-31', -40],
      ['2027-01-31', -4_000],
    ]);
    expect(await linesOf(typedLater, february)).toEqual([]);
    expect([await linesOf(undone, january), await linesOf(undone, february)]).toEqual([[], []]);
  });

  it('a return costs what its carrier billed for it, on the day of the return, and nothing once it is reversed', async () => {
    const billed = [
      { kind: 'return-fee', amount: 350 },
      { kind: 'fee-correction', amount: -50, createdAt: LATE },
    ] as const;
    const line = (amount: number): Told => ['return-fees', STORE, ORDER, amount, 'ordered'];

    expect(await told({ charges: billed })).toEqual([line(-350), line(50)]);
    expect(await told({ charges: [...billed, { kind: 'fee-reversed', amount: -300, createdAt: LATE }] })).toEqual([
      line(-350),
      line(300),
      line(50),
    ]);
  });

  it('money given back to a buyer counts on the day it was paid, less what was corrected, for its return', async () => {
    const entries = [
      { kind: 'proposal', amount: 2_500 },
      { kind: 'amount', amount: 2_000 },
      { kind: 'payment', amount: 2_000 },
      { kind: 'correction', amount: 200, corrects: 2, createdAt: LATE },
    ] as const;
    const given = moneyRows({ dues: [{ kind: 'buyer-refund', order: ORDER, returnId: RETURN, entries }] });
    const common = {
      line: 'refunds',
      storeId: STORE,
      codOrderId: ORDER,
      returnId: RETURN,
      day: DAY,
      splitBy: 'returned',
    };

    const lines = [...(await linesIn(given))].sort((one, other) => Number(one.amount) - Number(other.amount));

    expect(lines).toMatchObject([
      { ...common, amount: '-2000' },
      { ...common, amount: '200' },
    ]);
  });

  it('two refunds of one buyer count each once, the one of the exchange and the one of its return', async () => {
    const paid = (order: string, amount: number, returnId?: string): GivenDue => ({
      ...{ kind: 'buyer-refund', order, entries: [{ kind: 'payment', amount }] },
      ...(returnId === undefined ? {} : { returnId }),
    });

    expect(await told({ dues: [paid(SECOND_ORDER, 500), paid(ORDER, 2_500, RETURN)] })).toEqual([
      ['refunds', STORE, ORDER, -2_500, 'returned'],
      ['refunds', STORE, SECOND_ORDER, -500, 'returned'],
    ]);
  });

  it('a compensation is what was received less what was given back, each less its corrections', async () => {
    const entries = [
      { kind: 'amount', amount: 9_000 },
      { kind: 'payment', amount: 1_500 },
      { kind: 'correction', amount: 100, corrects: 1 },
      { kind: 'reversed', amount: 0 },
      { kind: 'given-back', amount: 1_000 },
      { kind: 'correction', amount: 50, corrects: 4 },
      { kind: 'kept', amount: 400 },
      { kind: 'correction', amount: 7, corrects: 6 },
    ] as const;
    const line = (amount: number): Told => ['compensation', STORE, ORDER, amount, 'ordered'];

    expect(await told({ dues: [{ kind: 'carrier-compensation', order: ORDER, entries }] })).toEqual(
      [line(-100), line(-1_000), line(1_500), line(50)].sort((one, other) => one.join().localeCompare(other.join())),
    );
  });

  it.each([
    ...(['payout-owed-back', 'compensation-returned', 'compensation-correction'] as const),
    ...(['settled-by-collection', 'paid-in-cash', 'undo'] as const),
  ])('%s is told by another row already', async (kind) => {
    expect(await told({ charges: [{ kind, amount: 700 }] })).toEqual([]);
  });

  it('each counts once on its day in the time of the business, and only in its range', async () => {
    const at = '2026-12-31T23:30:00.000Z';
    const given = moneyRows({
      collections: [{ at, differences: { 'delivery-fees': -300 }, covered: TWO.slice(0, 1) }],
      charges: [{ kind: 'return-fee', amount: 350, at }],
      dues: [
        { kind: 'buyer-refund', order: ORDER, entries: [{ kind: 'payment', amount: 100, at }] },
        { kind: 'carrier-compensation', order: ORDER, entries: [{ kind: 'payment', amount: 200, at }] },
      ],
    });

    expect(await linesIn(given)).toEqual([]);
    const january = await linesIn(given, [BEFORE, '2027-01-31T23:00:00.000Z']);
    expect(january.map(({ day, amount }) => [day, Number(amount)])).toEqual([
      ['2027-01-01', -300],
      ['2027-01-01', -350],
      ['2027-01-01', -100],
      ['2027-01-01', 200],
    ]);
  });

  it("holds nothing of another business's with the same ids", async () => {
    const money: GivenMoney = {
      collections: [
        {
          differences: { 'delivery-fees': -301, other: -40 },
          covered: [...TWO, { order: '7', amount: 90, isUnpaid: true }],
          leftWithYou: { owed: 10, corrections: [-10] },
        },
      ],
      charges: [{ kind: 'return-fee', amount: 350 }],
      dues: [
        { kind: 'buyer-refund', order: ORDER, entries: [{ kind: 'payment', amount: 100 }] },
        { kind: 'carrier-compensation', order: ORDER, entries: [{ kind: 'payment', amount: 200 }] },
      ],
    };
    const [ours, theirs] = [moneyRows(money), moneyRows(money, OTHER_BUSINESS)];

    expect(await linesIn(theirs)).toEqual([]);
    expect(await linesIn(together(ours, theirs))).toEqual(await linesIn(ours));
  });
});
