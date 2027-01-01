import { back, type CaseOrder, FIVE_THOUSAND, type RefundCase, sold } from './case';

const kept = (acceptedTotal: number): CaseOrder => ({
  ...FIVE_THOUSAND,
  acceptedTotal,
  accepted: { A: 1, B: 0 },
});
const THREE = sold({ C: { quantity: 3, total: 3_000 } });
const TWO_OF_THREE: CaseOrder = { ...THREE, acceptedTotal: 2_500, accepted: { C: 2 } };

export const REFUSED_GOODS_PROCESSED_FIRST: RefundCase = [
  'refused goods processed before the real cash was typed are owed nothing after it',
  [
    { orders: { order: FIVE_THOUSAND }, returns: { b: back({ B: 1 }, 10) }, owed: { b: 2_500 } },
    { orders: { order: kept(2_500) }, returns: { b: back({ B: 1 }, 10, { refused: { B: 1 } }) }, owed: {} },
  ],
];

export const ACCEPTED: readonly RefundCase[] = [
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
  REFUSED_GOODS_PROCESSED_FIRST,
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
  [
    'refused units that come back open no refund, and the two kept ones are owed in full after them',
    [
      {
        orders: { order: TWO_OF_THREE },
        returns: { refused: back({ C: 1 }, 10, { kind: 'refused', state: 'open' }) },
        owed: {},
      },
      { orders: { order: TWO_OF_THREE }, returns: { refused: back({ C: 1 }, 10, { kind: 'refused' }) }, owed: {} },
      {
        orders: { order: TWO_OF_THREE },
        returns: { refused: back({ C: 1 }, 10, { kind: 'refused' }), kept: back({ C: 2 }, 11) },
        owed: { kept: 2_000 },
      },
    ],
  ],
];
