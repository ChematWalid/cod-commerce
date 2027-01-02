import { type CollectionDifferenceCategory, type CollectionDifferenceView, NAMES_ITS_ORDERS } from '@cod/shared';
import type { CollectionAmounts } from './collection';
import { WriteOffNotAllowedError, WriteOffNoteRequiredError } from './write-off-errors';

const OTHER_REASON = 'other' satisfies CollectionDifferenceCategory;
const GIVEN_UP: readonly CollectionDifferenceCategory[] = [OTHER_REASON, NAMES_ITS_ORDERS];
const KEPT_FEES: readonly CollectionDifferenceCategory[] = ['delivery-fees'];

export interface PayoutJudged extends Pick<CollectionAmounts, 'receivedAmount' | 'expectedAmount'> {
  readonly walletId?: string | null;
  readonly lines: readonly CollectionDifferenceView[];
}

export interface WriteOffNeeds {
  readonly needsNote: boolean;
  readonly needsPermission: boolean;
}

export interface WriteOffGiven {
  readonly mayWriteOff: boolean;
  readonly note?: string;
}

export function writeOffNeedsOf({ walletId, receivedAmount, expectedAmount, lines }: PayoutJudged): WriteOffNeeds {
  const isIntoWallet = walletId !== null;
  const entering = isIntoWallet ? receivedAmount : 0;
  const isBeyondWhatEnters = (reasons: readonly CollectionDifferenceCategory[]): boolean =>
    lines
      .filter(({ category }) => reasons.includes(category))
      .reduce((takenOff, { amount }) => takenOff + Math.max(0, -amount), 0) > entering;
  const isGivenUp = isBeyondWhatEnters(GIVEN_UP);
  const isSettledByCharges = isIntoWallet && receivedAmount === 0 && expectedAmount === 0 && lines.length === 0;
  return {
    needsNote:
      !isIntoWallet ||
      lines.some(({ category }) => category === OTHER_REASON) ||
      isGivenUp ||
      isBeyondWhatEnters(KEPT_FEES),
    needsPermission: (entering === 0 && !isSettledByCharges) || isGivenUp,
  };
}

export function requireWriteOff(payout: PayoutJudged, { mayWriteOff, note }: WriteOffGiven): void {
  const { needsNote, needsPermission } = writeOffNeedsOf(payout);
  if (needsPermission && !mayWriteOff) throw new WriteOffNotAllowedError();
  if (needsNote && note === undefined) throw new WriteOffNoteRequiredError();
}
