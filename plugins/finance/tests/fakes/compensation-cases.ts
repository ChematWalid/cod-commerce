import type { DueEntryKind } from '@cod/shared';
import { expect } from 'vitest';
import type { CompensationStanding } from '../../domain/dues/compensation';
import type { ChargeShown } from './ended-parcel-cases';

export type CaseMoney =
  | { readonly kind: 'amount'; readonly amount: number }
  | { readonly kind: 'payment'; readonly amount: number }
  | { readonly kind: 'kept'; readonly amount: number }
  | { readonly kind: 'given-back'; readonly amount: number; readonly isFromWallet: boolean }
  | { readonly kind: 'correction'; readonly amount: number; readonly of: DueEntryKind };

export interface CompensationMoney {
  readonly held: number;
  readonly open: number;
  readonly wallet: number;
}

export interface CompensationWorld {
  heardLost(end: string): Promise<unknown>;
  heardNotLost(end: string): Promise<unknown>;
  entered(money: CaseMoney): Promise<unknown>;
  otherDelivered(cash: number): unknown;
  collected(): Promise<{ readonly expectedAmount: number; readonly difference: number }>;
  lastCollectionUndone(): Promise<unknown>;
  standings(): Promise<readonly CompensationStanding[]>;
  money(): Promise<CompensationMoney>;
  charges(): Promise<readonly ChargeShown[]>;
}

type Step = (world: CompensationWorld) => unknown;
export type CompensationCase = readonly [name: string, steps: readonly Step[]];

const lost =
  (end = 'l1'): Step =>
  (world) =>
    world.heardLost(end);
const notLost =
  (end = 'l1'): Step =>
  (world) =>
    world.heardNotLost(end);
const enters =
  (money: CaseMoney): Step =>
  (world) =>
    world.entered(money);
const typed = (amount: number): Step => enters({ kind: 'amount', amount });
const received = (amount: number): Step => enters({ kind: 'payment', amount });
const givenBack = (amount: number): Step => enters({ kind: 'given-back', amount, isFromWallet: true });
const fromNextPayout = (amount: number): Step => enters({ kind: 'given-back', amount, isFromWallet: false });
const kept = (amount: number): Step => enters({ kind: 'kept', amount });
const corrected = (of: DueEntryKind, amount: number): Step => enters({ kind: 'correction', amount, of });
const refused =
  (step: Step, code: string): Step =>
  async (world) => {
    const before = [await world.standings(), await world.money(), await world.charges()];
    await expect(Promise.resolve().then(() => step(world))).rejects.toMatchObject({ code });
    expect([await world.standings(), await world.money(), await world.charges()]).toEqual(before);
  };
const delivered =
  (cash: number): Step =>
  (world) =>
    world.otherDelivered(cash);
const collects =
  (expectedAmount: number): Step =>
  async (world) => {
    expect(await world.collected()).toMatchObject({ expectedAmount, difference: 0 });
  };
const payoutUndone: Step = (world) => world.lastCollectionUndone();
const stands =
  (...expected: readonly Partial<CompensationStanding>[]): Step =>
  async (world) => {
    const standings = await world.standings();
    expect(standings).toHaveLength(expected.length);
    expect(standings).toMatchObject(expected);
  };
const holds =
  (money: Partial<CompensationMoney>): Step =>
  async (world) => {
    expect(await world.money()).toMatchObject(money);
  };
const earns =
  (income: number): Step =>
  async (world) => {
    const [first] = await world.standings();
    expect((first?.received ?? 0) - (first?.givenBack ?? 0)).toBe(income);
  };
const charges =
  (...entries: readonly ChargeShown[]): Step =>
  async (world) => {
    expect(await world.charges()).toEqual(entries);
  };

const EXPECTED = { state: 'owed', isReversed: false, amount: null, left: null } as const;
const CLOSED = { state: 'settled', isReversed: true, left: 0 } as const;
const toAnswer = (left: number) => ({ state: 'to-answer', isReversed: true, left }) as const;
const NOT_REVERSED = 'finance.compensation-not-reversed';
const TOO_MUCH = 'finance.more-than-to-answer';
const RECEIVED_THEN_NOT_LOST = [lost(), typed(4_000), received(1_500), notLost()] as const;

export const ARRIVAL_CASES: readonly CompensationCase[] = [
  ['lost: one compensation with no amount, told twice', [lost(), lost(), stands(EXPECTED)]],
  [
    'lost, then not lost with nothing received: closed, each told twice',
    [lost(), notLost(), notLost(), stands(CLOSED), lost(), stands(CLOSED)],
  ],
  [
    'the correction comes before the loss: one closed compensation',
    [notLost(), stands(CLOSED), lost(), notLost(), stands(CLOSED)],
  ],
  ['lost, not lost, lost again: two, the second open', [lost(), notLost(), lost('l2'), stands(CLOSED, EXPECTED)]],
  [
    'lost again before the first loss is heard to be wrong: the second stays open',
    [lost(), lost('l2'), notLost(), stands(CLOSED, EXPECTED)],
  ],
];

export const MONEY_CASES: readonly CompensationCase[] = [
  [
    'expected 4 000, then 3 500, received in two parts: a wallet moves only when money comes',
    [
      ...[lost(), typed(4_000), typed(3_500), holds({ wallet: 0 }), received(1_500), holds({ wallet: 1_500 })],
      ...[stands({ state: 'owed', left: 2_000 }), received(2_000)],
      ...[stands({ state: 'settled', received: 3_500 }), holds({ wallet: 3_500 }), charges()],
    ],
  ],
  [
    'more than expected is received',
    [lost(), typed(3_500), received(4_000), stands({ state: 'settled', received: 4_000, left: 0 }), earns(4_000)],
  ],
  [
    'received before an amount is typed',
    [lost(), received(1_500), stands({ ...EXPECTED, received: 1_500 }), typed(1_500), stands({ state: 'settled' })],
  ],
  [
    'a payment typed too high is corrected',
    [
      ...[lost(), typed(3_500), received(3_500), corrected('payment', 2_000)],
      ...[stands({ state: 'owed', received: 1_500, left: 2_000 }), holds({ wallet: 1_500 })],
      refused(corrected('payment', 1_501), 'finance.correction-above-entry'),
    ],
  ],
  ['the carrier refuses', [lost(), typed(4_000), typed(0), stands({ state: 'settled', amount: 0, left: 0 })]],
  [
    'not lost with nothing received: closed, and nothing is expected any more',
    [lost(), typed(4_000), notLost(), stands(CLOSED), refused(typed(4_500), 'finance.compensation-reversed')],
  ],
  [
    'not lost with 1 500 received: given back in part, the rest kept',
    [
      ...[...RECEIVED_THEN_NOT_LOST, stands(toAnswer(1_500)), holds({ wallet: 1_500 })],
      ...[givenBack(1_000), stands(toAnswer(500)), holds({ wallet: 500 }), refused(givenBack(501), TOO_MUCH)],
      ...[refused(kept(501), TOO_MUCH), kept(500), stands({ ...CLOSED, kept: 500 }), holds({ wallet: 500 })],
      ...[earns(500), refused(givenBack(1), TOO_MUCH), charges()],
    ],
  ],
  [
    'not lost, then 4 000 arrive',
    [lost(), typed(4_000), notLost(), received(4_000), stands(toAnswer(4_000)), holds({ wallet: 4_000 })],
  ],
  [
    'still lost: nothing to give back or keep',
    [
      ...[lost(), received(1_500), refused(givenBack(1), NOT_REVERSED), refused(fromNextPayout(1), NOT_REVERSED)],
      refused(kept(1), NOT_REVERSED),
    ],
  ],
  [
    'taken from the next payout with 7 000 held: 5 500 are expected, and that payout has no difference',
    [
      ...[...RECEIVED_THEN_NOT_LOST, delivered(7_000), fromNextPayout(1_500), stands(CLOSED)],
      ...[holds({ held: 7_000, open: 1_500, wallet: 1_500 }), charges(['compensation-returned', 1_500])],
      ...[collects(5_500), holds({ held: 0, open: 0, wallet: 7_000 }), earns(0)],
    ],
  ],
  [
    '1 000 from the next payout typed for 100: the charge falls with it',
    [
      ...[...RECEIVED_THEN_NOT_LOST, fromNextPayout(1_000), corrected('given-back', 900)],
      ...[stands(toAnswer(1_400)), holds({ open: 100, wallet: 1_500 }), earns(1_400)],
      charges(['compensation-returned', 1_000], ['compensation-correction', -900]),
      refused(corrected('given-back', 101), 'finance.correction-above-entry'),
      ...[corrected('given-back', 100), stands(toAnswer(1_500)), holds({ open: 0 })],
    ],
  ],
  [
    'the same once a payout took the 1 000: the carrier owes 900',
    [
      ...[...RECEIVED_THEN_NOT_LOST, delivered(7_000), fromNextPayout(1_000), collects(6_000)],
      ...[corrected('given-back', 900), stands(toAnswer(1_400)), holds({ open: -900, wallet: 7_500 }), earns(1_400)],
      ...[delivered(2_000), collects(2_900), holds({ open: 0, wallet: 10_400 }), earns(1_400)],
    ],
  ],
  [
    'the same, then that payout undone: the 100 of the compensation are open again',
    [
      ...[...RECEIVED_THEN_NOT_LOST, delivered(7_000), fromNextPayout(1_000), collects(6_000)],
      ...[corrected('given-back', 900), payoutUndone, stands({ ...toAnswer(1_400), givenBack: 100 })],
      holds({ held: 7_000, open: 100, wallet: 1_500 }),
    ],
  ],
  [
    '1 000 given back typed for 100',
    [
      ...[...RECEIVED_THEN_NOT_LOST, givenBack(1_000), corrected('given-back', 900)],
      ...[stands(toAnswer(1_400)), holds({ wallet: 1_400, open: 0 }), earns(1_400), charges()],
    ],
  ],
  [
    '1 500 kept typed for 500: 1 000 can be given back',
    [
      ...[...RECEIVED_THEN_NOT_LOST, kept(1_500), corrected('kept', 1_000), stands(toAnswer(1_000))],
      ...[holds({ wallet: 1_500 }), givenBack(1_000), stands(CLOSED), holds({ wallet: 500 }), earns(500)],
    ],
  ],
  [
    'a payment is not corrected below what was given back or kept',
    [
      ...[...RECEIVED_THEN_NOT_LOST, givenBack(800), kept(200)],
      refused(corrected('payment', 501), 'finance.compensation-answered'),
      ...[corrected('payment', 500), stands({ ...CLOSED, received: 1_000 }), holds({ wallet: 200 })],
    ],
  ],
];
