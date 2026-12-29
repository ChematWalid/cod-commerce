import { AB, back, BOTH, type RefundCase, sold } from './case';

export const GOODS_COME_BACK: RefundCase = [
  'goods that come back are owed without the delivery',
  [{ orders: { order: AB }, returns: { a: back({ A: 1 }, 10) }, owed: { a: 2_000 } }],
];

export const ONE_OF_TWO_RETURNS_REVERSED: RefundCase = [
  'two returns are two refunds, and a reversed one is owed nothing',
  [
    {
      orders: { order: AB },
      returns: { a: back({ A: 1 }, 10), b: back({ B: 1 }, 11) },
      owed: { a: 2_000, b: 1_000 },
    },
    {
      orders: { order: AB },
      returns: { a: back({ A: 1 }, 10, { state: 'reversed' }), b: back({ B: 1 }, 11) },
      owed: { b: 1_000 },
    },
  ],
];

export const PACK_IN_TWO_RETURNS: RefundCase = [
  'half a pack is owed its share, and the other half the rest to the last dinar',
  [
    {
      orders: {
        order: sold({ P1: { quantity: 1, total: 1_600, pack: 'P' }, P2: { quantity: 3, total: 100, pack: 'P' } }),
      },
      returns: { first: back({ P2: 1 }, 10) },
      owed: { first: 33 },
    },
    {
      orders: {
        order: sold({ P1: { quantity: 1, total: 1_600, pack: 'P' }, P2: { quantity: 3, total: 100, pack: 'P' } }),
      },
      returns: { first: back({ P2: 1 }, 10), rest: back({ P1: 1, P2: 2 }, 11) },
      owed: { first: 33, rest: 1_667 },
    },
  ],
];

export const ORDINARY: readonly RefundCase[] = [
  GOODS_COME_BACK,
  [
    'a discount on the order takes its share',
    [{ orders: { order: { ...AB, discount: 300 } }, returns: { a: back({ A: 1 }, 10) }, owed: { a: 1_800 } }],
  ],
  ONE_OF_TWO_RETURNS_REVERSED,
  [
    'damaged units are owed, missing ones are not',
    [
      { orders: { order: AB }, returns: { a: back({ A: 1 }, 10, { damaged: { A: 1 } }) }, owed: { a: 2_000 } },
      { orders: { order: AB }, returns: { a: back(BOTH, 10, { missing: { A: 1 } }) }, owed: { a: 1_000 } },
      { orders: { order: AB }, returns: { a: back(BOTH, 10, { missing: BOTH }) }, owed: {} },
    ],
  ],
  [
    'goods that never reached the buyer are owed nothing',
    [
      {
        orders: { order: { ...AB, end: 'returned' } },
        returns: { a: back(BOTH, 10, { kind: 'undelivered' }) },
        owed: {},
      },
    ],
  ],
  [
    'a return still open is owed nothing',
    [{ orders: { order: AB }, returns: { a: back({ A: 1 }, 10, { state: 'open' }) }, owed: {} }],
  ],
  PACK_IN_TWO_RETURNS,
];
