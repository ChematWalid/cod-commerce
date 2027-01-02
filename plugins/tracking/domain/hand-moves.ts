import { isParcelEnd, type TrackingStatus, type UnheardReason } from '@cod/shared';
import { saysPartlyAccepted, type WordReader } from './partly-accepted';

/** What decides whether a member may move a parcel by hand. */
export interface HandMoves extends WordReader {
  readonly manualStatus: boolean;
  readonly loginRefused: boolean;
  readonly accountDeleted: boolean;
  readonly silentDays: number | null;
}

interface LastHeard {
  readonly carrierDeletedAt: Date | null;
  readonly rawStatus: string | null;
}

/** Why the parcel's carrier will never tell its end; null while it may, and for one that never reports anything. */
export function unheardOf(carrier: HandMoves | null, carrierDeletedAt: Date | null): UnheardReason | null {
  if (carrier === null || carrier.manualStatus) return null;
  if (carrier.accountDeleted) return 'account-deleted';
  if (carrier.loginRefused) return 'login-refused';
  if (carrierDeletedAt !== null) return 'parcel-gone';
  return carrier.silentDays === null ? null : 'carrier-silent';
}

export function movesByHand(
  carrier: HandMoves | null,
  { carrierDeletedAt, rawStatus }: LastHeard,
  status: TrackingStatus,
): boolean {
  if (status === 'lost') return false;
  if (carrier?.manualStatus === true) return true;
  if (status === 'delivered' && saysPartlyAccepted(carrier, rawStatus)) return true;
  return unheardOf(carrier, carrierDeletedAt) !== null && isParcelEnd(status);
}
