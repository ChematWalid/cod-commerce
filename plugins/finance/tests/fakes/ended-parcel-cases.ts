import type { CarrierChargeKind, ParcelEnd, PayoutState } from '@cod/shared';
import { expect } from 'vitest';
import type { Payout } from '../../application/collections/record-collection.service';

export interface MoneyShown {
  readonly held: number;
  readonly open: number;
  readonly wallet: number;
  readonly payoutState: PayoutState | null;
}

export interface CoverageShown {
  readonly isUnpaid: boolean;
  readonly isReleased: boolean;
}

export type ChargeShown = readonly [kind: CarrierChargeKind, amount: number];
type CasePayout = Partial<Pick<Payout, 'amount' | 'charges' | 'differences' | 'occurredAt'>>;

export interface EndedParcelWorld {
  readonly orderId: string;
  delivered(end: string, cash: number): unknown;
  cameBack(end: string, cash: number): unknown;
  endTakenBack(): unknown;
  otherDelivered(cash: number): unknown;
  heardReturn(end: string): Promise<unknown>;
  heardCorrection(end: string, from: ParcelEnd): Promise<unknown>;
  collected(isIntoWallet: boolean, payout: CasePayout): Promise<unknown>;
  openingBalance(): Promise<unknown>;
  undone(collection: number): Promise<unknown>;
  chargesPaid(amount: number): Promise<unknown>;
  corrected(kind: CarrierChargeKind, amount: number): Promise<unknown>;
  shown(): Promise<MoneyShown>;
  charges(): Promise<readonly ChargeShown[]>;
  coverage(): Promise<readonly CoverageShown[]>;
}

type Step = (world: EndedParcelWorld) => unknown;
export type EndedParcelCase = readonly [name: string, steps: readonly Step[]];

const CASH = 3_500;
const delivered =
  (end: string, cash = CASH): Step =>
  (world) =>
    world.delivered(end, cash);
const cameBack =
  (end: string, cash = 0): Step =>
  (world) =>
    world.cameBack(end, cash);
const takenBack: Step = (world) => world.endTakenBack();
const other: Step = (world) => world.otherDelivered(CASH);
const heardReturn =
  (end: string): Step =>
  (world) =>
    world.heardReturn(end);
const heardWrong =
  (end: string, from: ParcelEnd = 'delivered'): Step =>
  (world) =>
    world.heardCorrection(end, from);
const heardNotReturned = (end: string): Step => heardWrong(end, 'returned');
const collected =
  (payout: CasePayout = {}): Step =>
  (world) =>
    world.collected(true, payout);
const paidElsewhere: Step = (world) => world.collected(false, {});
const opened: Step = (world) => world.openingBalance();
const undone =
  (collection: number): Step =>
  (world) =>
    world.undone(collection);
const chargesPaid =
  (amount: number): Step =>
  (world) =>
    world.chargesPaid(amount);
const billed =
  (amount: number): Step =>
  (world) =>
    world.corrected('return-fee', amount);
const askedBack =
  (amount: number): Step =>
  (world) =>
    world.corrected('payout-owed-back', amount);
const shows =
  (held: number, open: number, wallet: number, payoutState: PayoutState | null = null): Step =>
  async (world) => {
    expect(await world.shown()).toEqual({ held, open, wallet, payoutState });
  };
const charges =
  (...entries: readonly ChargeShown[]): Step =>
  async (world) => {
    expect(await world.charges()).toEqual(entries);
  };
const covered =
  (isUnpaid: boolean, isReleased: boolean): Step =>
  async (world) => {
    expect(await world.coverage()).toEqual([{ isUnpaid, isReleased }]);
  };
const missing: Step = (world) =>
  world.collected(true, {
    amount: CASH,
    differences: [{ category: 'missing-parcels', amount: -CASH, orderIds: [world.orderId] }],
  });
const otherLine = (amount: number): CasePayout => ({
  amount: Math.max(amount, 0),
  differences: [{ category: 'other', amount }],
});

const OWED: ChargeShown = ['payout-owed-back', CASH];
const FEE: ChargeShown = ['return-fee', 350];
const REVERSED: ChargeShown = ['fee-reversed', -350];
const COLLECTED_WITH_ANOTHER = [delivered('d1'), other, collected()] as const;

export const ENDED_PARCEL_CASES: readonly EndedParcelCase[] = [
  [
    'a delivery corrected while held owes nothing',
    [delivered('d1'), takenBack, heardWrong('d1'), shows(0, 0, 0), charges()],
  ],
  [
    'a delivery corrected after it was collected is owed back, and cancels out once it is delivered for real',
    [
      ...COLLECTED_WITH_ANOTHER,
      ...[takenBack, heardWrong('d1'), shows(0, 3_500, 7_000), charges(OWED)],
      ...[delivered('d2'), shows(3_500, 3_500, 7_000)],
      ...[collected(), shows(0, 0, 7_000, 'withdrawn'), charges(OWED, ['settled-by-collection', -3_500])],
    ],
  ],
  [
    'a delivery corrected after it was collected and returned for real owes its fee too',
    [
      ...COLLECTED_WITH_ANOTHER,
      ...[takenBack, heardWrong('d1'), cameBack('r1'), heardReturn('r1')],
      ...[shows(0, 3_850, 7_000), charges(OWED, FEE)],
    ],
  ],
  [
    'a corrected delivery whose payout went into no wallet is owed back alike',
    [
      delivered('d1'),
      paidElsewhere,
      shows(0, 0, 0, 'paid'),
      takenBack,
      heardWrong('d1'),
      shows(0, 3_500, 0),
      charges(OWED),
    ],
  ],
  [
    'a corrected delivery of the opening balance is owed back alike',
    [delivered('d1'), opened, shows(0, 0, 0, 'paid'), takenBack, heardWrong('d1'), shows(0, 3_500, 0), charges(OWED)],
  ],
  [
    'a delivery named as missing was never paid, so it is released and nothing is owed back',
    [
      ...[delivered('d1'), other, missing, covered(true, false), takenBack, heardWrong('d1')],
      ...[covered(true, true), shows(0, 0, 3_500), charges()],
    ],
  ],
  [
    'a payout the carrier does not ask back is owed no more, and its undo leaves 0',
    [
      ...[...COLLECTED_WITH_ANOTHER, takenBack, heardWrong('d1'), askedBack(0), shows(0, 0, 7_000)],
      ...[undone(0), shows(3_500, 0, 0)],
      charges(OWED, ['payout-owed-back-correction', -3_500], ['undo', -3_500], ['undo', 3_500]),
    ],
  ],
  [
    'two corrections of one order heard late release its payout once, and a third delivery is held',
    [
      ...[delivered('d1'), collected(), takenBack, delivered('d2'), takenBack],
      ...[heardWrong('d1'), heardWrong('d2'), shows(0, 3_500, 3_500), charges(OWED)],
      ...[delivered('d3'), shows(3_500, 3_500, 3_500)],
    ],
  ],
  [
    'the undo of a payout counters what was owed back for it, and holds its other orders',
    [
      ...[...COLLECTED_WITH_ANOTHER, takenBack, heardWrong('d1'), undone(0)],
      ...[shows(3_500, 0, 0), charges(OWED, ['undo', -3_500])],
    ],
  ],
  [
    'the undo of a payout leaves an order alone that was delivered again and collected since',
    [
      ...[...COLLECTED_WITH_ANOTHER, takenBack, heardWrong('d1'), delivered('d2'), collected()],
      ...[undone(0), shows(3_500, -3_500, 0, 'withdrawn')],
    ],
  ],
  [
    'a payout undone before the correction is heard has nothing to give back',
    [delivered('d1'), collected(), takenBack, undone(0), heardWrong('d1'), shows(0, 0, 0), charges()],
  ],
  [
    'a real delivery is held once the correction of the first is heard',
    [
      ...[delivered('d1'), collected(), takenBack, delivered('d2'), shows(0, 0, 3_500, 'withdrawn')],
      ...[heardWrong('d1'), shows(3_500, 3_500, 3_500)],
    ],
  ],
  [
    'the correction of a delivery never collected leaves the payout of the next one alone',
    [
      delivered('d1'),
      takenBack,
      delivered('d2'),
      collected(),
      heardWrong('d1'),
      shows(0, 0, 3_500, 'withdrawn'),
      charges(),
    ],
  ],
  [
    'cash a returned parcel brought is owed back when the return was wrong, and its fee is reversed',
    [
      ...[cameBack('r1', 500), heardReturn('r1'), collected({ charges: 0 }), shows(0, 350, 500, 'withdrawn')],
      ...[takenBack, heardNotReturned('r1'), shows(0, 500, 500), charges(FEE, ['payout-owed-back', 500], REVERSED)],
    ],
  ],
  [
    'cash a returned parcel brought is owed back once it was delivered after all, whose full cash is held',
    [
      ...[cameBack('r1', 500), heardReturn('r1'), collected({ charges: 0 }), takenBack, delivered('d1')],
      ...[heardNotReturned('r1'), heardNotReturned('r1'), shows(3_500, 500, 500), covered(false, true)],
      ...[charges(FEE, ['payout-owed-back', 500], REVERSED), collected(), shows(0, 0, 3_500, 'withdrawn')],
    ],
  ],
  [
    'an open fee is reversed with its return, once',
    [
      ...[cameBack('r1'), heardReturn('r1'), shows(0, 350, 0), takenBack],
      ...[heardNotReturned('r1'), heardNotReturned('r1'), shows(0, 0, 0), charges(FEE, REVERSED)],
    ],
  ],
  [
    'a fee billed at 300 is reversed by 300',
    [
      ...[cameBack('r1'), heardReturn('r1'), billed(300), takenBack, heardNotReturned('r1')],
      ...[shows(0, 0, 0), charges(FEE, ['fee-correction', -50], ['fee-reversed', -300])],
    ],
  ],
  [
    'a fee billed at 0 has nothing to reverse',
    [
      ...[cameBack('r1'), heardReturn('r1'), billed(0), takenBack, heardNotReturned('r1')],
      ...[shows(0, 0, 0), charges(FEE, ['fee-correction', -350])],
    ],
  ],
  [
    'a fee settled by a payout is owed by the carrier, and the next payout brings it',
    [
      ...[cameBack('r1'), heardReturn('r1'), other, collected(), shows(0, 0, 3_150)],
      ...[takenBack, heardNotReturned('r1'), shows(0, -350, 3_150)],
      ...[delivered('d1'), collected(), shows(0, 0, 7_000, 'withdrawn')],
    ],
  ],
  [
    'a fee paid in cash is owed by the carrier, until it is known to keep it',
    [
      ...[cameBack('r1'), heardReturn('r1'), chargesPaid(350), shows(0, 0, -350)],
      ...[takenBack, heardNotReturned('r1'), shows(0, -350, -350), billed(350), shows(0, 0, -350)],
      charges(FEE, ['paid-in-cash', -350], REVERSED, ['fee-correction', 350]),
      ...[heardNotReturned('r1'), shows(0, 0, -350)],
    ],
  ],
  [
    'a parcel returned, corrected and returned again is charged twice, the first fee reversed',
    [
      ...[cameBack('r1'), heardReturn('r1'), takenBack, heardNotReturned('r1'), cameBack('r2'), heardReturn('r2')],
      ...[shows(0, 350, 0), charges(FEE, REVERSED, FEE)],
    ],
  ],
  [
    'a correction heard before its fee leaves no fee at all',
    [cameBack('r1'), takenBack, heardNotReturned('r1'), heardReturn('r1'), shows(0, 0, 0), charges()],
  ],
  [
    'cash that came for a parcel marked returned cancels out once it is corrected and covered',
    [
      ...[cameBack('r1'), collected(otherLine(3_500)), shows(0, 0, 3_500), takenBack, heardNotReturned('r1')],
      ...[delivered('d1'), collected(otherLine(-3_500)), shows(0, 0, 3_500, 'withdrawn')],
    ],
  ],
  [
    'cash typed on a returned order after the payout that brought it cancels out alike',
    [
      ...[cameBack('r1'), collected(otherLine(500)), cameBack('r1', 500), shows(500, 0, 500)],
      ...[collected(otherLine(-500)), shows(0, 0, 500, 'withdrawn')],
    ],
  ],
];
