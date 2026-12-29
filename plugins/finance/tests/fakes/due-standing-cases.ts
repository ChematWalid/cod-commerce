import type { DueEntryKind, DueState } from '@cod/shared';

export interface CaseDueEntry {
  readonly kind: DueEntryKind;
  readonly amount: number | null;
  readonly correctsIndex?: number;
}

const entry = (kind: DueEntryKind, amount: number | null, correctsIndex?: number): CaseDueEntry => ({
  ...{ kind, amount },
  ...(correctsIndex === undefined ? {} : { correctsIndex }),
});
const FIVE_HUNDRED = entry('proposal', 500);

export interface CaseStanding {
  readonly state: DueState;
  readonly amount: number;
  readonly paid: number;
  readonly left: number;
  readonly toReview: boolean;
}

const standing = (state: DueState, amount: number, paid: number): CaseStanding => ({
  ...{ state, amount, paid, left: amount - paid, toReview: false },
});
const toReview = (...given: Parameters<typeof standing>): CaseStanding => ({ ...standing(...given), toReview: true });

export const DUE_STANDING_CASES: readonly (readonly [
  name: string,
  entries: readonly CaseDueEntry[],
  expected: CaseStanding,
])[] = [
  ['proposed and not paid', [FIVE_HUNDRED], standing('owed', 500, 0)],
  ['paid in part', [FIVE_HUNDRED, entry('payment', 200)], standing('owed', 500, 200)],
  ['paid in two parts', [FIVE_HUNDRED, entry('payment', 200), entry('payment', 300)], standing('settled', 500, 500)],
  [
    'paid, with a payment corrected twice',
    [FIVE_HUNDRED, entry('payment', 500), entry('correction', 200, 1), entry('correction', 100, 1)],
    standing('owed', 500, 200),
  ],
  ['lowered by staff', [FIVE_HUNDRED, entry('amount', 300)], standing('owed', 300, 0)],
  ['lowered, then raised back', [FIVE_HUNDRED, entry('amount', 300), entry('amount', null)], standing('owed', 500, 0)],
  [
    'lowered, then proposed at even less',
    [FIVE_HUNDRED, entry('amount', 300), entry('proposal', 100)],
    toReview('owed', 100, 0),
  ],
  [
    'lowered, then proposed at more',
    [FIVE_HUNDRED, entry('amount', 300), entry('proposal', 900)],
    toReview('owed', 300, 0),
  ],
  ['lowered to nothing', [FIVE_HUNDRED, entry('amount', 0)], standing('settled', 0, 0)],
  ['proposed at nothing in the end', [FIVE_HUNDRED, entry('proposal', 0)], standing('settled', 0, 0)],
  [
    'paid before the proposal fell to nothing',
    [FIVE_HUNDRED, entry('payment', 500), entry('proposal', 0)],
    standing('overpaid', 0, 500),
  ],
  [
    'paid too much, then corrected to what is owed',
    [FIVE_HUNDRED, entry('payment', 500), entry('proposal', 100), entry('correction', 400, 1)],
    standing('settled', 100, 100),
  ],
  [
    'raised back to the full amount, then proposed at more',
    [FIVE_HUNDRED, entry('amount', 300), entry('amount', null), entry('proposal', 3_000)],
    standing('owed', 3_000, 0),
  ],
  [
    'paid up to its ceiling, then proposed at more',
    [FIVE_HUNDRED, entry('amount', 300), entry('payment', 300), entry('proposal', 3_000)],
    toReview('settled', 300, 300),
  ],
  [
    'lowered, then proposed at more and back at what staff saw',
    [FIVE_HUNDRED, entry('amount', 300), entry('proposal', 900), entry('proposal', 500)],
    standing('owed', 300, 0),
  ],
  [
    'lowered again once the proposal rose',
    [FIVE_HUNDRED, entry('amount', 300), entry('proposal', 3_000), entry('amount', 400)],
    standing('owed', 400, 0),
  ],
  [
    'paid, then proposed at less and accepted in full',
    [FIVE_HUNDRED, entry('amount', 300), entry('payment', 300), entry('proposal', 100), entry('amount', null)],
    standing('overpaid', 100, 300),
  ],
  [
    'paid, with a correction that names no payment',
    [FIVE_HUNDRED, entry('payment', 200), entry('correction', 100, 0)],
    standing('owed', 500, 200),
  ],
];
