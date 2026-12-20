import { type IntakeHoldReason, toBusinessId, toStoreId } from '@cod/shared';
import type { Placement } from '../../application/intake-transaction';
import { acceptedAnswerOf } from '../../domain/accepted-answer';
import type { IntakeClaim } from '../../domain/intake';
import { aDraft, aVerifiedToken } from './intake-fixtures';
import { A_HOLD_ID } from './recording-ports';

export const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
export const QUOTE_HASH = 'a'.repeat(64);
export const RECEIVED_AT = new Date('2026-11-28T12:00:00Z');

export const aPlacement = (): Placement => ({
  scope: SCOPE,
  quoteHash: QUOTE_HASH,
  token: aVerifiedToken(),
  draft: aDraft(),
  channel: 'storefront',
  signals: [],
  pricedWith: { orderCount: 0, uses: new Map() },
  receivedAt: RECEIVED_AT,
});

/**
 * The hold a duplicate of the placement wrote first: by `deviceId`, `msBefore` ms before the placement arrived, held
 * for `reasons` (a failed Turnstile by default).
 */
export const aHoldClaim = (
  deviceId: string,
  msBefore: number,
  reasons: readonly IntakeHoldReason[] = ['TURNSTILE_FAILED'],
): IntakeClaim => ({
  kind: 'hold',
  id: A_HOLD_ID,
  deviceId,
  reasons,
  createdAt: new Date(RECEIVED_AT.getTime() - msBefore),
  answer: acceptedAnswerOf({ id: A_HOLD_ID, track: null, token: aVerifiedToken(), draft: aDraft() }),
});
