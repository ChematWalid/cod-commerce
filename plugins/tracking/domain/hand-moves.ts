import { TERMINAL_TRACKING_STATUSES, type TrackingStatus, type UnheardReason } from '@cod/shared';

/** What decides whether a member may move a parcel by hand. */
export interface HandMoves {
  readonly manualStatus: boolean;
  readonly loginRefused: boolean;
  readonly accountDeleted: boolean;
}

/** Why the parcel's carrier will never tell its end; null while it may, and for one that never reports anything. */
export function unheardOf(carrier: HandMoves | null, carrierDeletedAt: Date | null): UnheardReason | null {
  if (carrier === null || carrier.manualStatus) return null;
  if (carrier.accountDeleted) return 'account-deleted';
  if (carrier.loginRefused) return 'login-refused';
  return carrierDeletedAt === null ? null : 'parcel-gone';
}

/**
 * Whether a member may bring a parcel to `status`: anywhere when its carrier reports nothing; only to its end once the
 * carrier will not tell it (D5126, D5127).
 */
export function movesByHand(carrier: HandMoves | null, carrierDeletedAt: Date | null, status: TrackingStatus): boolean {
  if (carrier?.manualStatus === true) return true;
  return unheardOf(carrier, carrierDeletedAt) !== null && TERMINAL_TRACKING_STATUSES.includes(status);
}
