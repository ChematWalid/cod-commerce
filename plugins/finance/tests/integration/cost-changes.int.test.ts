import { describe, expect, it } from 'vitest';
import { costRows, type GivenCosts } from '../fakes/cost-rows';
import { DAY, IN_TIME, LATE, moneyRows, STORE, together } from '../fakes/money-rows';
import { changesKit } from './changes-kit';
import { financeKit } from './finance-kit';

const kit = financeKit(1018);
const { told } = changesKit(kit);

describe('what changed the costs of a range after it ended', () => {
  const ofCosts = (costs: GivenCosts) => told(together(moneyRows({}), costRows(costs)));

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
    [
      'no old rate corrected late whose later days another rate covers',
      {
        spends: [{ spentOn: DAY, amount: 900, currency: 'USD' }],
        rates: [
          { validFrom: '2026-11-01', dzdPer100: 24_000, createdAt: IN_TIME },
          { validFrom: '2026-12-01', dzdPer100: 25_000, createdAt: IN_TIME },
          { validFrom: '2026-11-01', dzdPer100: 23_000, createdAt: LATE },
        ],
      },
      [],
    ],
    [
      'an old rate corrected late for the first spend that the later rate does not cover',
      {
        spends: ['2026-12-20', DAY, '2026-12-05'].map((spentOn) => ({ spentOn, amount: 900, currency: 'USD' })),
        rates: [
          { validFrom: '2026-12-08', dzdPer100: 25_000, createdAt: IN_TIME },
          { validFrom: '2026-11-01', dzdPer100: 23_000, createdAt: LATE },
        ],
      },
      [['rate-changed', null, '2026-12-05', '101']],
    ],
  ])('tells %s', async (_case, costs, changes) => {
    expect(await ofCosts(costs)).toEqual(changes);
  });
});
