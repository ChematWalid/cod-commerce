import type { DueEntryKind } from '@cod/shared';
import type { CompensationStanding } from '../../domain/dues/compensation';
import type { CaseDueEntry } from './due-standing-cases';

const entry = (kind: DueEntryKind, amount: number | null = null, correctsIndex?: number): CaseDueEntry => ({
  ...{ kind, amount },
  ...(correctsIndex === undefined ? {} : { correctsIndex }),
});
const REVERSED = entry('reversed');
const standing = (
  state: CompensationStanding['state'],
  left: number | null,
  change: Partial<CompensationStanding> = {},
): CompensationStanding => ({
  ...{ state, left, isReversed: false, amount: null, received: 0, givenBack: 0, kept: 0 },
  ...change,
});
const notLost = (left: number, change: Partial<CompensationStanding> = {}): CompensationStanding =>
  standing(left === 0 ? 'settled' : 'to-answer', left, { isReversed: true, ...change });

export const COMPENSATION_STANDING_CASES: readonly (readonly [
  name: string,
  entries: readonly CaseDueEntry[],
  expected: CompensationStanding,
])[] = [
  ['lost, and nobody said how much', [], standing('owed', null)],
  [
    'expected, then expected at less',
    [entry('amount', 4_000), entry('amount', 3_500)],
    standing('owed', 3_500, { amount: 3_500 }),
  ],
  ['received before an amount was typed', [entry('payment', 1_500)], standing('owed', null, { received: 1_500 })],
  [
    'received in part',
    [entry('amount', 3_500), entry('payment', 1_500)],
    standing('owed', 2_000, { amount: 3_500, received: 1_500 }),
  ],
  [
    'received in two parts',
    [entry('amount', 3_500), entry('payment', 1_500), entry('payment', 2_000)],
    standing('settled', 0, { amount: 3_500, received: 3_500 }),
  ],
  [
    'received above what was expected',
    [entry('amount', 3_500), entry('payment', 4_000)],
    standing('settled', 0, { amount: 3_500, received: 4_000 }),
  ],
  [
    'received, with the payment corrected twice',
    [entry('amount', 500), entry('payment', 500), entry('correction', 200, 1), entry('correction', 100, 1)],
    standing('owed', 300, { amount: 500, received: 200 }),
  ],
  ['refused by the carrier', [entry('amount', 4_000), entry('amount', 0)], standing('settled', 0, { amount: 0 })],
  ['not lost, with nothing received', [entry('amount', 4_000), REVERSED], notLost(0, { amount: 4_000 })],
  ['not lost, and no amount ever typed', [REVERSED], notLost(0)],
  [
    'not lost, with money in it',
    [entry('amount', 4_000), entry('payment', 1_500), REVERSED],
    notLost(1_500, { amount: 4_000, received: 1_500 }),
  ],
  ['received after it was not lost', [REVERSED, entry('payment', 4_000)], notLost(4_000, { received: 4_000 })],
  [
    'given back in part',
    [entry('payment', 1_500), REVERSED, entry('given-back', 1_000)],
    notLost(500, { received: 1_500, givenBack: 1_000 }),
  ],
  [
    'given back in part and the rest kept',
    [entry('payment', 1_500), REVERSED, entry('given-back', 1_000), entry('kept', 500)],
    notLost(0, { received: 1_500, givenBack: 1_000, kept: 500 }),
  ],
  [
    'given back, then corrected',
    [entry('payment', 1_500), REVERSED, entry('given-back', 1_000), entry('correction', 900, 2)],
    notLost(1_400, { received: 1_500, givenBack: 100 }),
  ],
  [
    'kept, then corrected',
    [entry('payment', 1_500), REVERSED, entry('kept', 1_500), entry('correction', 1_000, 2)],
    notLost(1_000, { received: 1_500, kept: 500 }),
  ],
];
