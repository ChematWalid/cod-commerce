import { AB, back, BOTH, exchangeOf, FULL, LOST, type RefundCase, swapped, TAKES_A } from './case';

const TAKES_A_AGAIN = exchangeOf('order', 2_000, 1_200, { placedOn: 8 });
const REPLACED = swapped('reversed', BOTH, { processedOn: 12 });

export const REPEATED: readonly RefundCase[] = [
  [
    'a failed exchange whose old goods had been processed owes them in full, until it is found again',
    [
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('processed', BOTH) }, owed: { exchange: 500 } },
      {
        orders: { order: AB, exchange: { ...FULL, end: 'returned' } },
        returns: { swap: swapped('processed', BOTH) },
        owed: { swap: 3_000 },
      },
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('processed', BOTH) }, owed: { exchange: 500 } },
    ],
  ],
  [
    'goods missing from the processed return of a failed exchange are not owed',
    [
      {
        orders: { order: AB, exchange: { ...FULL, ...LOST } },
        returns: { swap: swapped('processed', BOTH, { missing: { A: 1 } }) },
        owed: { swap: 1_000 },
      },
    ],
  ],
  [
    'an exchange found while its old goods are in a return is owed only once staff cancel that return',
    [
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10, { state: 'open' }) },
        owed: {},
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('open', BOTH), all: back(BOTH, 10, { state: 'void' }) },
        owed: { exchange: 500 },
      },
    ],
  ],
  [
    'the credit of a found exchange is not owed while staff hold its old goods in a return, and is again after',
    [
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('void', BOTH) }, owed: { exchange: 500 } },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10, { state: 'open' }) },
        owed: {},
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10, { state: 'void' }) },
        owed: { exchange: 500 },
      },
    ],
  ],
  [
    'of two failed exchanges of the same goods, both found, the first one stands, as its return is the first to reopen',
    [
      {
        orders: { order: AB, exchange: { ...TAKES_A, ...LOST }, second: { ...TAKES_A_AGAIN, ...LOST } },
        returns: {
          swap: swapped('void', { A: 1 }),
          again: swapped('void', { A: 1 }, { exchange: 'second' }),
          rest: back({ B: 1 }, 10, { state: 'open' }),
        },
        owed: {},
      },
      {
        orders: { order: AB, exchange: TAKES_A, second: TAKES_A_AGAIN },
        returns: {
          swap: swapped('void', { A: 1 }),
          again: swapped('void', { A: 1 }, { exchange: 'second' }),
          rest: back({ B: 1 }, 10, { state: 'open' }),
        },
        owed: { exchange: 500 },
      },
      {
        orders: { order: AB, exchange: TAKES_A, second: TAKES_A_AGAIN },
        returns: {
          swap: swapped('open', { A: 1 }),
          again: swapped('void', { A: 1 }, { exchange: 'second' }),
          rest: back({ B: 1 }, 10, { state: 'void' }),
        },
        owed: { exchange: 500 },
      },
    ],
  ],
  [
    'an exchange on its way again after its return was reversed is owed once it arrives',
    [
      {
        orders: { order: AB, exchange: { ...FULL, end: 'away' } },
        returns: { swap: REPLACED, again: swapped('planned', BOTH) },
        owed: {},
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: REPLACED, again: swapped('open', BOTH) },
        owed: { exchange: 500 },
      },
    ],
  ],
  [
    'goods of a reversed exchange return are owed by the return that brought them after all',
    [
      {
        orders: { order: AB, exchange: { ...FULL, ...LOST } },
        returns: { swap: REPLACED, again: swapped('void', BOTH), all: back(BOTH, 14) },
        owed: { all: 3_000 },
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: REPLACED, again: swapped('void', BOTH), all: back(BOTH, 14) },
        owed: { all: 500 },
      },
    ],
  ],
];
