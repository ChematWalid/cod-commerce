import type { CollectionDifferenceCategory, CollectionDifferenceView } from '@cod/shared';
import type { CollectionAmounts } from './collection';
import { cashOf } from './coverage';
import { WriteOffNotAllowedError, WriteOffNoteRequiredError } from './write-off-errors';

const OTHER_REASON = 'other' satisfies CollectionDifferenceCategory;
const KEPT_FEES = 'delivery-fees' satisfies CollectionDifferenceCategory;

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
  const isBeyondWhatEnters = (reason: CollectionDifferenceCategory): boolean =>
    -cashOf(lines.filter(({ category }) => category === reason)) > entering;
  const isSettledByCharges = isIntoWallet && receivedAmount === 0 && expectedAmount === 0 && lines.length === 0;
  return {
    needsNote:
      !isIntoWallet || lines.some(({ category }) => category === OTHER_REASON) || isBeyondWhatEnters(KEPT_FEES),
    needsPermission: (entering === 0 && !isSettledByCharges) || isBeyondWhatEnters(OTHER_REASON),
  };
}

export function requireWriteOff(payout: PayoutJudged, { mayWriteOff, note }: WriteOffGiven): void {
  const { needsNote, needsPermission } = writeOffNeedsOf(payout);
  if (needsPermission && !mayWriteOff) throw new WriteOffNotAllowedError();
  if (needsNote && note === undefined) throw new WriteOffNoteRequiredError();
}
