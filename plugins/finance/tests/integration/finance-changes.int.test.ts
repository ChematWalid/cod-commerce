import { describe, expect, it } from 'vitest';
import { costRows } from '../fakes/cost-rows';
import {
  AT,
  DAY,
  type GivenMoney,
  IN_TIME,
  LATE,
  moneyRows,
  OTHER_BUSINESS,
  STORE,
  together,
} from '../fakes/money-rows';
import { changesKit } from './changes-kit';
import { financeKit } from './finance-kit';

const kit = financeKit(1010);
const { changesIn, told } = changesKit(kit);
const AFTER = '2027-01-03T10:00:00.000Z';
const ORDER = '5';

describe('what changed the money of a range after it ended', () => {
  const ofMoney = (money: GivenMoney) => told(together(moneyRows(money), costRows({})));

  const paid = { order: ORDER, amount: 3_500 };
  const covered = [paid];
  const differences = { 'delivery-fees': -300 };
  const payment = (times: object) => [{ kind: 'payment', amount: 900, ...times }] as const;

  it.each<[string, GivenMoney, (string | null)[][]]>([
    [
      'a return fee told late, corrected and reversed, and none told in time',
      {
        charges: [
          { kind: 'return-fee', amount: 350, createdAt: IN_TIME },
          { kind: 'fee-correction', amount: -50, createdAt: LATE, order: '6' },
          { kind: 'fee-reversed', amount: -300, createdAt: LATE, order: '7' },
          { kind: 'return-fee', amount: 350, at: AFTER, createdAt: LATE },
          { kind: 'paid-in-cash', amount: -350, createdAt: LATE },
        ],
      },
      [
        ['return-fee-changed', STORE, DAY, '6'],
        ['return-fee-changed', STORE, DAY, '7'],
      ],
    ],
    [
      'a refund typed late and one corrected, and none paid after the range',
      {
        dues: [
          { kind: 'buyer-refund', order: '5', entries: payment({ createdAt: LATE }) },
          {
            ...{ kind: 'buyer-refund', order: '6' },
            entries: [...payment({}), { kind: 'correction', amount: 100, corrects: 0, createdAt: LATE }],
          },
          { kind: 'buyer-refund', order: '7', entries: payment({ at: AFTER, createdAt: LATE }) },
          { kind: 'buyer-refund', order: '8', entries: [{ kind: 'proposal', amount: 1, createdAt: LATE }] },
        ],
      },
      [
        ['refund-changed', STORE, DAY, '5'],
        ['refund-changed', STORE, DAY, '6'],
      ],
    ],
    [
      'a compensation received or given back late, and nothing when it is only expected or kept',
      {
        dues: [
          { kind: 'carrier-compensation', order: '5', entries: payment({ createdAt: LATE }) },
          {
            ...{ kind: 'carrier-compensation', order: '6' },
            entries: [
              ...payment({}),
              { kind: 'given-back', amount: 400, createdAt: LATE },
              { kind: 'kept', amount: 400, createdAt: LATE },
              { kind: 'correction', amount: 9, corrects: 2, createdAt: LATE },
            ],
          },
          { kind: 'carrier-compensation', order: '7', entries: [{ kind: 'amount', amount: 1, createdAt: LATE }] },
        ],
      },
      [
        ['compensation-changed', STORE, DAY, '5'],
        ['compensation-changed', STORE, DAY, '6'],
      ],
    ],
    [
      'a payout with differences undone later, and none undone within the range or that moved no figure',
      {
        collections: [
          { undoneAt: LATE, covered, differences },
          { undoneAt: IN_TIME, covered, differences },
          { covered, differences },
          { undoneAt: LATE, covered },
        ],
      },
      [['collection-undone', null, DAY, null]],
    ],
    [
      'a payout without differences that was left with you in time and undone later',
      {
        collections: [{ undoneAt: LATE, covered, leftWithYou: { owed: 3_500, corrections: [-3_500], at: IN_TIME } }],
      },
      [['collection-undone', null, DAY, null]],
    ],
    ['no payout received after the range', { collections: [{ at: AFTER, undoneAt: LATE, differences, covered }] }, []],
    [
      'a parcel never paid whose delivery never was, in its store, and one whose fees fall to the others',
      {
        collections: [
          {
            differences: { 'missing-parcels': -3_500 },
            covered: [{ ...paid, isUnpaid: true, releasedAt: LATE }],
          },
          { differences, covered: [{ ...paid, order: '6', releasedAt: LATE }] },
          { covered: [{ ...paid, order: '7', releasedAt: LATE }] },
          { differences, covered: [{ ...paid, order: '8', releasedAt: IN_TIME }] },
        ],
      },
      [
        ['collection-released', null, DAY, '6'],
        ['collection-released', STORE, DAY, '5'],
      ],
    ],
    [
      'a payout left with you, on the day it was received',
      { collections: [{ covered, leftWithYou: { owed: 3_500, corrections: [-3_500], at: LATE } }] },
      [['owed-back-corrected', STORE, DAY, ORDER]],
    ],
  ])('tells %s', async (_case, money, changes) => {
    expect(await ofMoney(money)).toEqual(changes);
  });

  it('tells January of a payout received on 31 January and typed in on 1 February, and nothing to February (issue 894)', async () => {
    const [at, createdAt] = ['2027-01-31T09:00:00.000Z', '2027-02-01T09:00:00.000Z'];
    const given = together(moneyRows({ collections: [{ at, createdAt, differences, covered }] }), costRows({}));
    const [begins, ends, februaryEnds] = [
      '2026-12-31T23:00:00.000Z',
      '2027-01-31T23:00:00.000Z',
      '2027-02-28T23:00:00.000Z',
    ];

    expect(await changesIn(given, [begins, ends])).toMatchObject([
      { kind: 'collection-told-late', day: '2027-01-31', recordedAt: new Date(createdAt) },
    ]);
    expect(await changesIn(given, [ends, februaryEnds])).toEqual([]);
  });

  it("holds nothing of another business's with the same ids", async () => {
    const booked = { dueOn: DAY, amount: 20_000, createdAt: LATE };
    const given = (business?: string) =>
      together(
        moneyRows(
          {
            charges: [{ kind: 'return-fee', amount: 350, createdAt: LATE }],
            dues: [{ kind: 'buyer-refund', order: ORDER, entries: payment({ createdAt: LATE }) }],
            collections: [{ at: AT, undoneAt: LATE, differences, covered: [{ ...paid, releasedAt: LATE }] }],
          },
          business,
        ),
        costRows(
          {
            expenses: [
              { entries: [booked] },
              { schedule: 'per-order', amounts: [{ validFrom: '2026-11-01', amount: 50, createdAt: LATE }] },
            ],
            salaries: [booked],
            spends: [{ spentOn: DAY, amount: 900, currency: 'USD', createdAt: LATE }],
            rates: [{ validFrom: '2026-11-01', dzdPer100: 24_000, createdAt: LATE }],
          },
          business,
        ),
      );
    const ours = await changesIn(given());

    expect(ours).toHaveLength(9);
    expect(await changesIn(given(OTHER_BUSINESS))).toEqual([]);
    expect(await changesIn(together(given(), given(OTHER_BUSINESS)))).toHaveLength(ours.length);
  });
});
