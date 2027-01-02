import type { CarrierChargeKind } from '@cod/shared';

export interface CaseEntry {
  readonly kind: CarrierChargeKind;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly aboutIndex?: number;
}

const NOVEMBER = new Date('2026-11-10T10:00:00Z');
const DECEMBER = new Date('2026-12-05T10:00:00Z');

const entryOn =
  (occurredAt: Date) =>
  (kind: CarrierChargeKind, amount: number, aboutIndex?: number): CaseEntry => ({
    ...{ kind, amount, occurredAt },
    ...(aboutIndex === undefined ? {} : { aboutIndex }),
  });
const nov = entryOn(NOVEMBER);
const dec = entryOn(DECEMBER);

const FEE = nov('return-fee', 500);
const LATER_FEE = dec('return-fee', 300);
const PAYOUT = dec('settled-by-collection', -500);

export const OPENING_CHARGE_CASES: readonly (readonly [
  name: string,
  entries: readonly CaseEntry[],
  settled: number,
])[] = [
  ['a fee settled by a later payout, then another fee', [FEE, PAYOUT, LATER_FEE], 0],
  ['the same with that payout undone', [FEE, PAYOUT, LATER_FEE, dec('undo', 500, 1)], 500],
  ['a fee paid in cash before the day, undone later', [FEE, nov('paid-in-cash', -500), dec('undo', 500, 1)], 500],
  ['a fee corrected later to 350', [FEE, nov('fee-correction', -150, 0)], 350],
  ['a fee reversed later', [FEE, nov('fee-reversed', -500, 0)], 0],
  ['a fee paid, then corrected to 350', [FEE, nov('paid-in-cash', -500), nov('fee-correction', -150, 0)], -150],
  ['a later debt and its undo', [dec('payout-owed-back', 2_000), dec('undo', -2_000, 0)], 0],
  [
    'a fee and a later debt settled together, then another fee',
    [FEE, dec('payout-owed-back', 2_000), dec('settled-by-collection', -2_500), LATER_FEE],
    0,
  ],
  [
    'a later fee paid, then corrected to nothing',
    [dec('return-fee', 400), dec('paid-in-cash', -400), dec('fee-correction', -400, 0)],
    0,
  ],
  ['a later fee paid, then lowered', [LATER_FEE, dec('paid-in-cash', -300), dec('fee-correction', -100, 0)], 0],
  [
    'a later fee paid, reversed and collected back, then another fee',
    [
      dec('return-fee', 350),
      dec('paid-in-cash', -350),
      dec('fee-reversed', -350, 0),
      dec('settled-by-collection', 350),
      LATER_FEE,
    ],
    0,
  ],
  [
    'a later compensation corrected and collected, then another fee',
    [
      dec('compensation-returned', 350),
      dec('settled-by-collection', -350),
      dec('compensation-correction', -350, 0),
      dec('settled-by-collection', 350),
      LATER_FEE,
    ],
    0,
  ],
];
