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

export const OPENING_CHARGE_CASES: readonly (readonly [
  name: string,
  entries: readonly CaseEntry[],
  settled: number,
])[] = [
  ['a fee and a later one', [FEE, LATER_FEE], 500],
  [
    'a fee whose payout was undone, then another fee',
    [FEE, dec('settled-by-collection', -500), LATER_FEE, dec('undo', 500, 1)],
    500,
  ],
  ['a fee paid in cash before the day, undone later', [FEE, nov('paid-in-cash', -500), dec('undo', 500, 1)], 500],
  ['a fee corrected later to 350', [FEE, nov('fee-correction', -150, 0)], 350],
  ['a fee reversed later', [FEE, nov('fee-reversed', -500, 0)], 0],
  ['a later debt whose payout was undone', [dec('payout-owed-back', 2_000), dec('undo', -2_000, 0)], 0],
  ['a fee and a later debt', [FEE, dec('compensation-returned', 2_000)], 500],
  [
    'a later compensation corrected, then a fee',
    [dec('compensation-returned', 350), dec('compensation-correction', -350, 0), LATER_FEE],
    0,
  ],
];
