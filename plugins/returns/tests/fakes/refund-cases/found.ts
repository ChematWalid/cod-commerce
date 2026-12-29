import { AB, back, BOTH, FULL, LOST, type RefundCase, sold, swapped } from './case';

const TWO = sold({ C: { quantity: 2, total: 2_000 } });
const SHORT_PAID = { ...AB, acceptedTotal: 1_700 };
const PACK = sold({ P1: { quantity: 1, total: 1_600, pack: 'P' }, P2: { quantity: 3, total: 100, pack: 'P' } });
const TWO_OF_THREE = sold({ C: { quantity: 3, total: 3_000 } }, { acceptedTotal: 2_500, accepted: { C: 2 } });
const A_MISSING = { missing: { A: 1 } } as const;
const A_FOUND = { ...A_MISSING, found: { A: 1 } } as const;

export const MISSING_UNIT_FOUND: RefundCase = [
  'a missing unit found later is owed as if it had come with the others',
  [
    { orders: { order: TWO }, returns: { a: back({ C: 2 }, 10, { missing: { C: 1 } }) }, owed: { a: 1_000 } },
    {
      orders: { order: TWO },
      returns: { a: back({ C: 2 }, 10, { missing: { C: 1 }, found: { C: 1 } }) },
      owed: { a: 2_000 },
    },
  ],
];

export const FOUND: readonly RefundCase[] = [
  MISSING_UNIT_FOUND,
  [
    'only the units found are owed, not those still missing',
    [
      {
        orders: { order: AB },
        returns: { a: back(BOTH, 10, { missing: BOTH, found: { B: 1 } }) },
        owed: { a: 1_000 },
      },
    ],
  ],
  [
    'a found unit never takes the refunds of an order above what was paid',
    [
      {
        orders: { order: SHORT_PAID },
        returns: { a: back({ A: 1 }, 10, A_MISSING), b: back({ B: 1 }, 11) },
        owed: { b: 566 },
      },
      {
        orders: { order: SHORT_PAID },
        returns: { a: back({ A: 1 }, 10, A_FOUND), b: back({ B: 1 }, 11) },
        owed: { a: 1_133, b: 567 },
      },
    ],
  ],
  [
    'a refused unit found is owed nothing',
    [
      {
        orders: { order: { ...AB, acceptedTotal: 1_500, accepted: { A: 0, B: 1 } } },
        returns: { a: back({ A: 1 }, 10, { ...A_FOUND, refused: { A: 1 } }) },
        owed: {},
      },
    ],
  ],
  [
    'of a refused and a paid unit in one return, the first to arrive is the refused one and the one found is owed',
    [
      {
        orders: { order: TWO_OF_THREE },
        returns: { a: back({ C: 2 }, 10, { refused: { C: 1 }, missing: { C: 1 } }) },
        owed: {},
      },
      {
        orders: { order: TWO_OF_THREE },
        returns: { a: back({ C: 2 }, 10, { refused: { C: 1 }, missing: { C: 1 }, found: { C: 1 } }) },
        owed: { a: 1_000 },
      },
    ],
  ],
  [
    'a unit found in a return that is reversed counts once, in the return that brings it again',
    [
      { orders: { order: AB }, returns: { a: back(BOTH, 10, A_FOUND) }, owed: { a: 3_000 } },
      { orders: { order: AB }, returns: { a: back(BOTH, 10, { ...A_FOUND, state: 'reversed' }) }, owed: {} },
      {
        orders: { order: AB },
        returns: { a: back(BOTH, 10, { ...A_FOUND, state: 'reversed' }), again: back(BOTH, 12) },
        owed: { again: 3_000 },
      },
    ],
  ],
  [
    'a unit found of goods that were exchanged changes nothing while the exchange stands, and is owed once it failed',
    [
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('processed', BOTH, A_FOUND) },
        owed: { exchange: 500 },
      },
      {
        orders: { order: AB, exchange: { ...FULL, ...LOST } },
        returns: { swap: swapped('processed', BOTH, A_FOUND) },
        owed: { swap: 3_000 },
      },
    ],
  ],
  [
    'a found product of a pack is owed its own share',
    [
      {
        orders: { order: PACK },
        returns: { a: back({ P1: 1, P2: 3 }, 10, { missing: { P1: 1, P2: 1 } }) },
        owed: { a: 66 },
      },
      {
        orders: { order: PACK },
        returns: { a: back({ P1: 1, P2: 3 }, 10, { missing: { P1: 1, P2: 1 }, found: { P2: 1 } }) },
        owed: { a: 100 },
      },
    ],
  ],
];
