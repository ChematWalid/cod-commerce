import { AB, back, BOTH, type CaseOrder, exchangeOf, FULL, type RefundCase, type RefundStep, swapped } from './case';

const AWAY = { ...AB, end: 'away' } as const satisfies CaseOrder;
const A_BACK = back({ A: 1 }, 10);
const A_REVERSED = back({ A: 1 }, 10, { state: 'reversed' });
const SWAPPED = swapped('planned', BOTH);
const NEXT = exchangeOf('exchange', 2_000, 1_500, { placedOn: 9 });
const NEXT_SWAPPED = swapped('open', { N: 1 }, { of: 'exchange', exchange: 'next' });

const wrongDelivery = (heardFirst: string, afterIt: RefundStep): RefundCase => [
  `goods of a delivery that was wrong are owed nothing, ${heardFirst}, also once they are delivered for real`,
  [
    { orders: { order: AB }, returns: { a: A_BACK }, owed: { a: 2_000 } },
    afterIt,
    { orders: { order: AWAY }, returns: { a: A_REVERSED }, owed: {} },
    { orders: { order: AB }, returns: { a: A_REVERSED }, owed: {} },
  ],
];
export const WRONG_DELIVERY = wrongDelivery('the order first', {
  ...{ orders: { order: AWAY }, returns: { a: A_BACK }, owed: {} },
});

export const CAME_BACK_INSTEAD: RefundCase = [
  'goods of an order that came back instead of being delivered are owed nothing, though their return stays',
  [
    { orders: { order: AB }, returns: { a: A_BACK }, owed: { a: 2_000 } },
    { orders: { order: { ...AB, end: 'returned' } }, returns: { a: A_BACK }, owed: {} },
  ],
];

export const EXCHANGE_OF_ORDER_NEVER_DELIVERED: RefundCase = [
  'an exchange of an order that was never delivered is owed nothing, nor are its goods when they come back',
  [
    { orders: { order: AB, exchange: FULL }, returns: { swap: SWAPPED }, owed: { exchange: 500 } },
    { orders: { order: AWAY, exchange: FULL }, returns: { swap: SWAPPED }, owed: {} },
    {
      orders: { order: AWAY, exchange: FULL },
      returns: { swap: SWAPPED, new: back({ N: 1 }, 14, { of: 'exchange' }) },
      owed: {},
    },
  ],
];

export const CORRECTED: readonly RefundCase[] = [
  WRONG_DELIVERY,
  wrongDelivery('its return first', { orders: { order: AB }, returns: { a: A_REVERSED }, owed: {} }),
  CAME_BACK_INSTEAD,
  [
    'an exchange whose delivery was wrong is owed nothing until it is delivered for real',
    [
      { orders: { order: AB, exchange: FULL }, returns: { swap: SWAPPED }, owed: { exchange: 500 } },
      { orders: { order: AB, exchange: { ...FULL, end: 'away' } }, returns: { swap: SWAPPED }, owed: {} },
      { orders: { order: AB, exchange: FULL }, returns: { swap: SWAPPED }, owed: { exchange: 500 } },
    ],
  ],
  EXCHANGE_OF_ORDER_NEVER_DELIVERED,
  [
    'a whole chain of exchanges is owed nothing once its first order was never delivered',
    [
      {
        orders: { order: AB, exchange: FULL, next: NEXT },
        returns: { swap: SWAPPED, again: NEXT_SWAPPED },
        owed: { exchange: 500, next: 500 },
      },
      {
        orders: { order: AWAY, exchange: FULL, next: NEXT },
        returns: { swap: SWAPPED, again: NEXT_SWAPPED },
        owed: {},
      },
    ],
  ],
  [
    'old goods refunded apart are owed in full again once the delivery of their exchange was wrong',
    [
      {
        orders: { order: AB, exchange: { ...FULL, end: 'away' } },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 3_000 },
      },
      {
        orders: { order: AB, exchange: FULL },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 500 },
      },
      {
        orders: { order: AB, exchange: { ...FULL, end: 'away' } },
        returns: { swap: swapped('void', BOTH), all: back(BOTH, 10) },
        owed: { all: 3_000 },
      },
    ],
  ],
];
