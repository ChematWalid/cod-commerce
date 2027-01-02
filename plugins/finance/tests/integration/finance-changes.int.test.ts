import type { ProfitChangeKind } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type GivenRows, overRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { financeChangesSql } from '../../index';
import { costRows, type GivenCosts } from '../fakes/cost-rows';
import {
  AT,
  BEFORE,
  BUSINESS,
  DAY,
  FROM,
  type GivenMoney,
  IN_TIME,
  LATE,
  moneyRows,
  OTHER_BUSINESS,
  STORE,
  together,
} from '../fakes/money-rows';
import { financeKit } from './finance-kit';

const kit = financeKit(1010);
const SQL = financeChangesSql({ business: '$1', from: '$2', before: '$3' });
const AFTER = '2027-01-03T10:00:00.000Z';
const ORDER = '5';

interface Change {
  readonly kind: ProfitChangeKind;
  readonly storeId: string | null;
  readonly day: string;
  readonly recordedAt: Date;
  readonly codOrderId: string | null;
  readonly expenseId: string | null;
  readonly adSpendId: string | null;
  readonly rateId: string | null;
}

describe('what changed the money of a range after it ended', () => {
  const changesIn = (given: GivenRows) => overRows(kit.sql)<Change>(SQL, [BUSINESS, FROM, BEFORE], given);
  const told = async (given: GivenRows): Promise<(string | null)[][]> =>
    (await changesIn(given))
      .map(({ kind, storeId, day, recordedAt, codOrderId, expenseId, adSpendId, rateId }) => {
        expect(recordedAt.toISOString()).toBe(LATE);
        return [kind, storeId, day, codOrderId ?? expenseId ?? adSpendId ?? rateId];
      })
      .sort((one, other) => one.join().localeCompare(other.join()));
  const ofMoney = (money: GivenMoney) => told(together(moneyRows(money), costRows({})));
  const ofCosts = (costs: GivenCosts) => told(together(moneyRows({}), costRows(costs)));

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
      'a payout undone later, and none undone within the range',
      { collections: [{ undoneAt: LATE, covered }, { undoneAt: IN_TIME, covered }, { covered }] },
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

  it.todo('tells of a payout received on 31 January and typed in on 1 February (issue 894)');

  const entry = (dueOn: string, createdAt: string, amount = 20_000) => ({ dueOn, amount, createdAt });
  const perOrder = (more: object) => ({ schedule: 'per-order', startsOn: '2026-11-01', ...more }) as const;
  const since = (validFrom: string, createdAt: string) => ({ validFrom, amount: 50, createdAt });

  it.each<[string, GivenCosts, (string | null)[][]]>([
    [
      'a cost booked late or corrected, and a salary, and none of another month',
      {
        expenses: [
          { storeId: STORE, entries: [entry(DAY, LATE), entry('2027-01-01', LATE), entry(DAY, IN_TIME)] },
          { entries: [entry('2026-11-30', LATE)] },
        ],
        salaries: [entry('2026-12-31', LATE), entry('2026-12-01', IN_TIME), entry('2027-01-01', LATE)],
      },
      [
        ['expense-changed', STORE, DAY, '1'],
        ['salary-changed', null, '2026-12-31', null],
      ],
    ],
    [
      'an amount per order set for a past day, on the first day of the range it reaches',
      {
        expenses: [
          perOrder({ amounts: [since('2026-11-01', LATE)] }),
          perOrder({ amounts: [since('2026-11-01', IN_TIME), since('2026-12-20', LATE)] }),
          perOrder({ amounts: [since('2026-11-01', LATE), since('2026-11-15', IN_TIME)] }),
          perOrder({ amounts: [since('2026-11-01', LATE)], endsOn: '2026-11-30' }),
          perOrder({ amounts: [since('2027-01-01', LATE)] }),
          { amounts: [since(DAY, LATE)] },
        ],
      },
      [
        ['order-expense-changed', null, '2026-12-01', '1'],
        ['order-expense-changed', null, '2026-12-20', '2'],
      ],
    ],
    [
      'a cost per order ended in the past, and another category where the range has some of it',
      {
        expenses: [
          perOrder({
            endsOn: '2026-12-14',
            changes: [{ kind: 'ended-in-past', fromDay: '2026-12-15', createdAt: LATE }],
          }),
          perOrder({ changes: [{ kind: 'category', fromDay: '2026-11-01', createdAt: LATE }] }),
          perOrder({ endsOn: '2026-11-15', changes: [{ kind: 'category', fromDay: '2026-11-01', createdAt: LATE }] }),
          {
            entries: [entry('2026-11-10', IN_TIME), entry(DAY, IN_TIME), entry('2026-12-20', IN_TIME)],
            changes: [{ kind: 'category', fromDay: '2026-11-10', createdAt: LATE }],
          },
          {
            entries: [entry('2026-11-10', IN_TIME)],
            changes: [{ kind: 'category', fromDay: '2026-11-10', createdAt: LATE }],
          },
          perOrder({ changes: [{ kind: 'category', fromDay: '2026-11-01', createdAt: IN_TIME }] }),
        ],
      },
      [
        ['expense-redefined', null, '2026-12-01', '2'],
        ['expense-redefined', null, DAY, '4'],
        ['expense-redefined', null, '2026-12-15', '1'],
      ],
    ],
    [
      'ad spend typed late and one corrected, each once, under the first of them',
      {
        spends: [
          { spentOn: DAY, amount: 900, createdAt: LATE, storeId: STORE },
          { spentOn: DAY, amount: 900, corrections: [{ amount: -100, createdAt: LATE }] },
          { spentOn: '2027-01-01', amount: 900, createdAt: LATE },
          { spentOn: DAY, amount: 900 },
        ],
      },
      [
        ['ad-spend-changed', null, DAY, '2'],
        ['ad-spend-changed', STORE, DAY, '1'],
      ],
    ],
    [
      'a rate given late for a day ads were paid in its currency, and no other',
      {
        spends: [
          { spentOn: DAY, amount: 900, currency: 'USD' },
          { spentOn: '2026-12-20', amount: 900, currency: 'USD' },
        ],
        rates: [
          { validFrom: '2026-11-01', dzdPer100: 24_000, createdAt: LATE },
          { validFrom: '2026-12-15', dzdPer100: 24_000, createdAt: LATE },
          { validFrom: '2026-12-25', dzdPer100: 24_000, createdAt: LATE },
          { validFrom: '2027-02-01', dzdPer100: 24_000, createdAt: LATE },
          { validFrom: '2026-11-01', dzdPer100: 26_000, createdAt: LATE, currency: 'EUR' },
          { validFrom: '2026-11-01', dzdPer100: 24_000, createdAt: IN_TIME },
        ],
      },
      [
        ['rate-changed', null, DAY, '100'],
        ['rate-changed', null, '2026-12-20', '101'],
      ],
    ],
  ])('tells %s', async (_case, costs, changes) => {
    expect(await ofCosts(costs)).toEqual(changes);
  });

  it("holds nothing of another business's with the same ids", async () => {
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
            expenses: [{ entries: [entry(DAY, LATE)] }, perOrder({ amounts: [since('2026-11-01', LATE)] })],
            salaries: [entry(DAY, LATE)],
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
