import { type IntakeHoldReason, SPAM_HOLD_REASONS } from '@cod/shared';
import { REPLAY_WINDOW_MS } from './constants';
import type { BuyerSnapshot, IntakeClaim } from './intake';

/**
 * Whether a re-submit of a claimed token gets the claim's answer again (D3409): the same device within the replay
 * window (a double tap or a retry). Any other reuse is `used`, so a token can never place a second order, and a held
 * intake turns into an order only when its own clean duplicate adopts it ({@link adoptsHold}).
 */
export function replaysClaim(claim: IntakeClaim, deviceId: string, receivedAt: Date): boolean {
  if (claim.deviceId !== deviceId) return false;
  // Either order: a concurrent duplicate can arrive a moment before the winner it then waits for.
  return Math.abs(receivedAt.getTime() - claim.createdAt.getTime()) <= REPLAY_WINDOW_MS;
}

const SPAM_REASONS: ReadonlySet<IntakeHoldReason> = new Set(SPAM_HOLD_REASONS);

/**
 * Whether a clean placement takes over the hold its own duplicate wrote (D3450): a hold by the same device within the
 * replay window. A double tap or second tab sends one Turnstile token twice, and the copy that reached siteverify
 * second (or found the device bucket spent) was held only for being the copy. A hold the spam engine weighed (a test
 * order, a junk phone, velocity) is never adopted: a clean twin must not erase a spam review (D4508).
 */
export function adoptsHold(claim: IntakeClaim, deviceId: string, receivedAt: Date): boolean {
  if (claim.kind !== 'hold' || claim.reasons.some((reason) => SPAM_REASONS.has(reason))) return false;
  return replaysClaim(claim, deviceId, receivedAt);
}

/** Whether two reads of a buyer's history agree: same order count and same use of every offer (D3405). */
export function sameBuyerSnapshot(left: BuyerSnapshot, right: BuyerSnapshot): boolean {
  if (left.orderCount !== right.orderCount || left.uses.size !== right.uses.size) return false;
  return [...left.uses].every(([offerId, uses]) => right.uses.get(offerId) === uses);
}

/** The claim reference the replay cache keeps for a placed order (D3409). */
export const orderClaimRef = (codOrderId: string): string => `order:${codOrderId}`;

/** The claim reference the replay cache keeps for a held intake (D3409). */
export const holdClaimRef = (holdId: string): string => `hold:${holdId}`;
