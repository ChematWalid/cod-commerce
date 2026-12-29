import { AB, back, BOTH, exchangeOf, FULL, LOST, one, type RefundCase, sold, swapped, TAKES_A } from './case';

const CAPS = sold({ C: { quantity: 3, total: 100 } });
const CAP_SWAPPED = sold({ N: one(33) }, { delivery: 0, exchangeOf: 'order', credit: 33, placedOn: 5 });

export const TOGETHER: readonly RefundCase[] = [
  [
    'what an exchange was credited is not owed again for the rest',
    [
      {
        orders: { order: AB, exchange: exchangeOf('order', 2_000, 2_000) },
        returns: { swap: swapped('processed', { A: 1 }), rest: back({ B: 1 }, 14) },
        owed: { rest: 1_000 },
      },
    ],
  ],
  [
    'the goods of an exchange that paid out are owed what its credit paid for them',
    [
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('processed', BOTH), new: back({ N: 1 }, 14, { of: 'exchange' }) },
        owed: { exchange: 500, new: 2_000 },
      },
    ],
  ],
  [
    'a refused exchange whose old goods came back is owed the whole credit once, by the return',
    [
      {
        orders: { order: AB, exchange: { ...FULL, end: 'returned' } },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 3_000 },
      },
    ],
  ],
  [
    'an exchange found after its old goods were refunded takes what it used off the refund',
    [
      {
        orders: { order: AB, exchange: { ...FULL, ...LOST } },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 3_000 },
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 500 },
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10), new: back({ N: 1 }, 15, { of: 'exchange' }) },
        owed: { all: 500, new: 2_000 },
      },
    ],
  ],
  [
    'an exchange found while its old goods can still come back is owed once, before and after they do',
    [
      { orders: { order: AB, exchange: { ...FULL, ...LOST } }, returns: { swap: swapped('void', BOTH) }, owed: {} },
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('void', BOTH) }, owed: { exchange: 500 } },
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('open', BOTH) }, owed: { exchange: 500 } },
      { orders: { order: AB, exchange: FULL }, returns: { swap: swapped('processed', BOTH) }, owed: { exchange: 500 } },
    ],
  ],
  [
    'the refund of the rest does not move when the exchange is found, before or after returns heard it',
    [
      {
        orders: { order: AB, exchange: { ...TAKES_A, ...LOST } },
        returns: { swap: swapped('void', { A: 1 }), rest: back({ B: 1 }, 10) },
        owed: { rest: 1_000 },
      },
      {
        orders: { order: AB, exchange: TAKES_A },
        returns: { swap: swapped('void', { A: 1 }), rest: back({ B: 1 }, 10) },
        owed: { rest: 1_000, exchange: 500 },
      },
      {
        orders: { order: AB, exchange: TAKES_A },
        returns: { swap: swapped('open', { A: 1 }), rest: back({ B: 1 }, 10) },
        owed: { rest: 1_000, exchange: 500 },
      },
    ],
  ],
  [
    'a failed exchange counts for nothing when the real cash is typed after it',
    [
      {
        orders: {
          order: { ...AB, acceptedTotal: 1_500, accepted: { A: 0, B: 1 } },
          exchange: { ...TAKES_A, ...LOST },
        },
        returns: { swap: swapped('void', { A: 1 }), rest: back({ B: 1 }, 10) },
        owed: { rest: 1_000 },
      },
    ],
  ],
  [
    'the last dinar goes to the return after the exchange was placed, whenever the old goods arrived',
    [
      {
        orders: { order: CAPS, exchange: CAP_SWAPPED },
        returns: { swap: swapped('processed', { C: 1 }, { processedOn: 12 }), rest: back({ C: 2 }, 10) },
        owed: { rest: 67 },
      },
    ],
  ],
  [
    'of two exchanges of the same goods, both delivered, only the one whose goods come back is owed',
    [
      {
        orders: {
          order: AB,
          exchange: TAKES_A,
          second: exchangeOf('order', 2_000, 1_200, { placedOn: 8 }),
        },
        returns: {
          swap: swapped('void', { A: 1 }),
          again: swapped('open', { A: 1 }, { exchange: 'second' }),
        },
        owed: { second: 800 },
      },
      {
        orders: {
          order: AB,
          exchange: TAKES_A,
          second: exchangeOf('order', 2_000, 1_200, { placedOn: 8 }),
        },
        returns: {
          swap: swapped('void', { A: 1 }),
          again: swapped('processed', { A: 1 }, { exchange: 'second' }),
          rest: back({ B: 1 }, 14),
        },
        owed: { second: 800 },
      },
    ],
  ],
];
