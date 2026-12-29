import type { ReturnKind, ReturnState } from '@cod/shared';

export type Goods = Readonly<Record<string, number>>;
export type OrderEnd = 'delivered' | 'away' | 'lost' | 'returned' | 'cancelled';

export interface SoldUnit {
  readonly quantity: number;
  readonly total: number;
  readonly pack?: string;
}

export interface CaseOrder {
  readonly units: Readonly<Record<string, SoldUnit>>;
  readonly delivery: number;
  readonly discount?: number;
  readonly end: OrderEnd;
  readonly acceptedTotal?: number;
  readonly accepted?: Goods;
  readonly exchangeOf?: string;
  readonly credit?: number;
  readonly placedOn: number;
}

export interface CaseReturn {
  readonly of: string;
  readonly kind: ReturnKind;
  readonly state: ReturnState;
  readonly units: Goods;
  readonly refused?: Goods;
  readonly damaged?: Goods;
  readonly missing?: Goods;
  readonly exchange?: string;
  readonly processedOn?: number;
}

export interface RefundStep {
  readonly orders: Readonly<Record<string, CaseOrder>>;
  readonly returns: Readonly<Record<string, CaseReturn>>;
  /** By the return or the exchange that opened the refund; what is not named is owed nothing. */
  readonly owed: Readonly<Record<string, number>>;
}

export type RefundCase = readonly [name: string, steps: readonly RefundStep[]];

export const caseDay = (day: number): Date => new Date(Date.UTC(2026, 10, day, 10));

const one = (total: number): SoldUnit => ({ quantity: 1, total });
const sold = (units: CaseOrder['units'], change: Partial<CaseOrder> = {}): CaseOrder => ({
  ...{ units, delivery: 500, end: 'delivered', placedOn: 1 },
  ...change,
});
const exchangeOf = (exchanged: string, credit: number, total: number, change: Partial<CaseOrder> = {}): CaseOrder =>
  sold({ N: one(total - 500) }, { exchangeOf: exchanged, credit, placedOn: 5, ...change });
const back = (units: Goods, processedOn: number, change: Partial<CaseReturn> = {}): CaseReturn => ({
  ...{ of: 'order', kind: 'after-delivery', state: 'processed', units, processedOn },
  ...change,
});
const swapped = (state: ReturnState, units: Goods, change: Partial<CaseReturn> = {}): CaseReturn => ({
  ...{ of: 'order', kind: 'exchange', state, units, exchange: 'exchange' },
  ...(state === 'processed' ? { processedOn: 12 } : {}),
  ...change,
});

const AB = sold({ A: one(2_000), B: one(1_000) });
const FIVE_THOUSAND = sold({ A: one(2_000), B: one(2_500) });
const FULL = exchangeOf('order', 3_000, 2_500);
const BOTH = { A: 1, B: 1 };
const LOST = { end: 'lost' } as const;

const EXCHANGES: readonly RefundCase[] = [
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

const ORDINARY: readonly RefundCase[] = [
  [
    'goods that come back are owed without the delivery',
    [{ orders: { order: AB }, returns: { a: back({ A: 1 }, 10) }, owed: { a: 2_000 } }],
  ],
  [
    'a discount on the order takes its share',
    [{ orders: { order: { ...AB, discount: 300 } }, returns: { a: back({ A: 1 }, 10) }, owed: { a: 1_800 } }],
  ],
  [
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
  ],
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
  [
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
  ],
];

const kept = (acceptedTotal: number): CaseOrder => ({
  ...FIVE_THOUSAND,
  acceptedTotal,
  accepted: { A: 1, B: 0 },
});
const THREE = sold({ C: { quantity: 3, total: 3_000 } });
const TWO_OF_THREE: CaseOrder = { ...THREE, acceptedTotal: 2_500, accepted: { C: 2 } };

const ACCEPTED: readonly RefundCase[] = [
  ...(
    [
      [2_500, 2_000],
      [2_200, 2_000],
      [1_800, 1_800],
    ] as const
  ).map(([paid, owed]): RefundCase => [
    `an order accepted in part for ${String(paid)} owes ${String(owed)} for the goods kept`,
    [{ orders: { order: kept(paid) }, returns: { a: back({ A: 1 }, 10) }, owed: { a: owed } }],
  ]),
  [
    'refused goods processed before the real cash was typed are owed nothing after it',
    [
      { orders: { order: FIVE_THOUSAND }, returns: { b: back({ B: 1 }, 10) }, owed: { b: 2_500 } },
      { orders: { order: kept(2_500) }, returns: { b: back({ B: 1 }, 10, { refused: { B: 1 } }) }, owed: {} },
    ],
  ],
  [
    'the two units kept of three are worth 2 000, with the refused one processed before the cash was typed',
    [
      { orders: { order: THREE }, returns: { refused: back({ C: 1 }, 10) }, owed: { refused: 1_000 } },
      { orders: { order: TWO_OF_THREE }, returns: { refused: back({ C: 1 }, 10, { refused: { C: 1 } }) }, owed: {} },
      {
        orders: { order: TWO_OF_THREE },
        returns: { refused: back({ C: 1 }, 10, { refused: { C: 1 } }), kept: back({ C: 2 }, 11) },
        owed: { kept: 2_000 },
      },
    ],
  ],
  [
    'the two units kept of three are worth 2 000, with the cash typed first',
    [{ orders: { order: TWO_OF_THREE }, returns: { kept: back({ C: 2 }, 10) }, owed: { kept: 2_000 } }],
  ],
];

const TAKES_A = exchangeOf('order', 2_000, 1_500);
const CAPS = sold({ C: { quantity: 3, total: 100 } });
const CAP_SWAPPED = sold({ N: one(33) }, { delivery: 0, exchangeOf: 'order', credit: 33, placedOn: 5 });

const TOGETHER: readonly RefundCase[] = [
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

export const REFUND_CASES: readonly RefundCase[] = [...EXCHANGES, ...ORDINARY, ...ACCEPTED, ...TOGETHER];
