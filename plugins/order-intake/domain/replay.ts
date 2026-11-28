import { REPLAY_WINDOW_MS } from './constants';
import type { BuyerSnapshot, IntakeClaim } from './intake';

/**
 * Whether a re-submit of a claimed token gets the claim's answer again (D3409): the same device within the replay
 * window (a double tap or a retry). Any other reuse is `used`, so a token can never place a second order or turn a
 * held intake into an order.
 */
export function replaysClaim(claim: IntakeClaim, deviceId: string, receivedAt: Date): boolean {
  if (claim.deviceId !== deviceId) return false;
  // Either order: a concurrent duplicate can arrive a moment before the winner it then waits for.
  return Math.abs(receivedAt.getTime() - claim.createdAt.getTime()) <= REPLAY_WINDOW_MS;
}

/** Whether two reads of a buyer's history agree: same order count and same use of every offer (D3405). */
export function sameBuyerSnapshot(left: BuyerSnapshot, right: BuyerSnapshot): boolean {
  if (left.orderCount !== right.orderCount || left.uses.size !== right.uses.size) return false;
  return [...left.uses].every(([offerId, uses]) => right.uses.get(offerId) === uses);
}
