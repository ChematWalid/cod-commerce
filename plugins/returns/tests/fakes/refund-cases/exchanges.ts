import { AB, BOTH, exchangeOf, FULL, one, type RefundCase, sold, swapped } from './case';

export const EXCHANGES: readonly RefundCase[] = [
  [
    'an exchange worth less than its credit is owed the rest, whatever became of its old goods',
    [
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('planned', BOTH) }, owed: { exchange: 500 } },
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('open', BOTH) }, owed: { exchange: 500 } },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('processed', BOTH, { missing: { A: 1 }, damaged: { B: 1 } }) },
        owed: { exchange: 500 },
      },
    ],
  ],
  ...(['away', 'returned', 'lost', 'cancelled'] as const).map((end): RefundCase => [
    `an exchange that is ${end} is owed nothing`,
    [{ orders: { order: AB, exchange: { ...FULL, end } }, returns: { swap: swapped('planned', BOTH) }, owed: {} }],
  ]),
  [
    'an exchange worth its credit is owed nothing',
    [
      {
        orders: { order: AB, exchange: exchangeOf('order', 3_000, 3_000) },
        returns: { swap: swapped('open', BOTH) },
        owed: {},
      },
    ],
  ],
  [
    'an exchange accepted in part is owed its credit less what was kept',
    [
      {
        orders: {
          order: AB,
          exchange: sold(
            { N: one(1_500), M: one(2_000) },
            { exchangeOf: 'order', credit: 3_000, placedOn: 5, acceptedTotal: 2_000, accepted: { N: 1, M: 0 } },
          ),
        },
        returns: { swap: swapped('open', BOTH) },
        owed: { exchange: 1_000 },
      },
    ],
  ],
  [
    'the credit of an exchange whose original never arrived was not paid, nor that of an exchange of it',
    [
      {
        orders: {
          order: { ...AB, end: 'away' },
          exchange: FULL,
          next: exchangeOf('exchange', 2_000, 1_500, { placedOn: 9 }),
        },
        returns: {
          swap: swapped('processed', BOTH),
          again: swapped('open', { N: 1 }, { of: 'exchange', exchange: 'next' }),
        },
        owed: {},
      },
    ],
  ],
];
