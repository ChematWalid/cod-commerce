import { CARRIER_LIMITS, type CarrierAdapter, type ParcelOutcome, type ParcelRejection } from '@cod/shared';
import { MAX_CARRIER_CALLS, MS_PER_SECOND, NOT_REACHED_DELAY_SECONDS, OUTDATED_DETAIL } from '../domain/constants';
import { loginStampOf } from '../domain/login-stamp';
import type { ParcelRecord } from '../domain/parcel';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import { canAskAgain } from '../domain/unanswered';
import type { CarrierCallFailure } from './carrier-calls';
import type { ParcelFailure } from './parcel-settlement';

/** What handing one parcel to its carrier came to. */
export type Handover =
  /** The carrier has it, and its tracking number is saved. */
  | { readonly kind: 'accepted' }
  | ({ readonly kind: 'failed' } & ParcelFailure)
  /** The carrier made nothing now, or may still be making it; ask again in a while. */
  | { readonly kind: 'later'; readonly why: string; readonly delaySeconds: number; readonly callStartedAt: Date | null }
  /** It may have been made, or our own database failed; the queue's next attempt finds out. */
  | { readonly kind: 'again'; readonly why: string };

/** What the carrier said, and which version of the order it said it of. */
export interface Answer {
  readonly outcome: ParcelOutcome | undefined;
  readonly hash: string | null;
  /** When the create it answers for began. */
  readonly startedAt: Date | null;
  /** False while an earlier create may still make a parcel: a refusal of this one says nothing of that. */
  readonly isAlone: boolean;
}

/** No create was started now, for a reason that says what becomes of the parcel. */
export interface NotAsked {
  readonly end: Handover;
}

export const CREATE_GRACE = 'create_grace';

/** One line within the shared limit; the carrier's words may quote the buyer, so they are stored and never logged. */
const detailOf = (text: string | null): string | null =>
  text?.replaceAll(/[\p{Cc}\p{Cs}]+/gu, ' ').slice(0, CARRIER_LIMITS.detailMax) ?? null;

/** The end of a refused parcel; a refusal says nothing of an earlier create that may still be under way (B1). */
export const refusedAs = (
  { reason, detail }: ParcelRejection,
  { isAlone }: Answer,
  { callStartedAt }: ParcelRecord,
): Handover => ({
  kind: 'failed',
  reason,
  detail: detailOf(detail),
  callStartedAt: isAlone ? null : callStartedAt,
});

/**
 * The end of a parcel whose order stopped being confirmed (R23). Unless `isProvenNone`, an earlier create may have made it.
 */
export const notConfirmed = ({ callStartedAt }: ParcelRecord, isProvenNone: boolean): Handover => ({
  kind: 'failed',
  reason: 'notConfirmed',
  detail: null,
  callStartedAt: isProvenNone ? null : callStartedAt,
});

/** The end of a parcel the carrier may have: a person decides what to do about it. */
export const noAnswer = (callStartedAt: Date | null, detail: string | null = null): Handover => ({
  kind: 'failed',
  reason: 'carrierNoAnswer',
  detail,
  callStartedAt,
});

/** How many seconds after a create the carrier can no longer make its parcel. */
export const fullGraceOf = ({ capabilities }: CarrierAdapter): number =>
  Math.max(CARRIER_LIMITS.createGraceSeconds, capabilities.lateCreateSeconds ?? 0);

/** How long before `now` a create started; for ever when there was none. */
export const secondsBetween = (startedAt: Date | null, now: Date): number =>
  startedAt === null ? Infinity : (now.getTime() - startedAt.getTime()) / MS_PER_SECOND;

/**
 * How many seconds after a create a carrier's "none" is proof. One that dedupes needs none: it would answer the late
 * parcel again. That holds for the same version of the order only, or an old one would pass for the new.
 */
export const graceOf = (adapter: CarrierAdapter, sameVersion: boolean): number =>
  adapter.capabilities.idempotentReference && sameVersion ? 0 : fullGraceOf(adapter);

/**
 * The carrier has none, but its last create began too recently for that to prove anything: puts the parcel off for the
 * rest of the grace, unless it has no call left to ask again with.
 */
export const tooEarly = ({ attempts, callStartedAt }: ParcelRecord, delaySeconds: number): Handover =>
  attempts + 1 >= MAX_CARRIER_CALLS
    ? noAnswer(callStartedAt)
    : { kind: 'later', why: CREATE_GRACE, delaySeconds, callStartedAt };

/**
 * What becomes of a parcel this call certainly did not send, because the carrier is down (issue 716), or null for any
 * other failure. The call takes back its own mark, never an earlier one's. An open breaker lets a parcel wait only
 * when none was ever asked for: one the carrier may have is settled at once, by a person (D5712).
 */
export function notReached(failure: CarrierCallFailure, { attempts, callStartedAt }: ParcelRecord): Handover | null {
  const isDown = failure.kind === 'unavailable' && failure.notSent === true;
  const isKeptBack = failure.kind === 'breaker_open' && callStartedAt === null;
  if (!isDown && !isKeptBack) return null;
  if (attempts + 1 >= MAX_CARRIER_CALLS) {
    return { kind: 'failed', reason: 'carrierUnavailable', detail: null, callStartedAt };
  }
  const why = isDown ? 'not_reached' : 'breaker_open';
  return { kind: 'later', why, delaySeconds: NOT_REACHED_DELAY_SECONDS, callStartedAt };
}

/**
 * The end of a parcel an earlier call may have made, when asking again could make a second, ship an old
 * version or ask another login.
 */
export function hopelessRetryOf(
  { callStartedAt, attempts, inputHash, loginStamp }: ParcelRecord,
  adapter: CarrierAdapter | undefined,
  { hash, account }: { readonly hash: string; readonly account: CarrierAccountRecord },
): Handover | null {
  if (callStartedAt === null) return null;
  if (attempts >= MAX_CARRIER_CALLS || !canAskAgain(adapter)) return noAnswer(callStartedAt);
  const isOutdated = loginStamp !== loginStampOf(account) || (adapter?.findParcel === undefined && inputHash !== hash);
  return isOutdated ? noAnswer(callStartedAt, OUTDATED_DETAIL) : null;
}
