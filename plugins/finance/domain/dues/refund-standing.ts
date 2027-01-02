import type { DueStanding } from './due';

export interface RefundStanding extends DueStanding {
  readonly heldElsewhere: number;
  readonly countedElsewhere: number;
}

const givenTooMuchIn = (refunds: readonly DueStanding[]): number =>
  refunds.reduce((sum, { left }) => sum + Math.max(-left, 0), 0);

export function refundStandingAmong(own: DueStanding, others: readonly DueStanding[]): RefundStanding {
  const leftInAll = others.reduce((sum, { left }) => sum + left, own.left);
  if (own.left <= 0) {
    const toGetBack = Math.max(own.left, Math.min(leftInAll, 0));
    return { ...own, heldElsewhere: 0, countedElsewhere: toGetBack - own.left };
  }
  const left = Math.min(own.left, Math.max(leftInAll, 0));
  const state = left === 0 ? 'settled' : 'owed';
  return { ...own, state, left, heldElsewhere: givenTooMuchIn(others), countedElsewhere: 0 };
}
