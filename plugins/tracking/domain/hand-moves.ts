import { isParcelEnd, type TrackingStatus, type UnheardReason } from '@cod/shared';
import { saysPartlyAccepted } from './partly-accepted';
import type { TrackedParcel } from './ports/apply-parcel-event.port';

/** What decides whether a member may move a parcel by hand. */
export interface HandMoves {
  readonly manualStatus: boolean;
  readonly loginRefused: boolean;
  readonly accountDeleted: boolean;
  readsAsPartlyAccepted(rawStatus: string): boolean;
}

/** Why the parcel's carrier will never tell its end; null while it may, and for one that never reports anything. */
export function unheardOf(carrier: HandMoves | null, carrierDeletedAt: Date | null): UnheardReason | null {
  if (carrier === null || carrier.manualStatus) return null;
  if (carrier.accountDeleted) return 'account-deleted';
  if (carrier.loginRefused) return 'login-refused';
  return carrierDeletedAt === null ? null : 'parcel-gone';
}

export function movesByHand(
  carrier: HandMoves | null,
  { carrierDeletedAt, rawStatus }: Pick<TrackedParcel, 'carrierDeletedAt' | 'rawStatus'>,
  status: TrackingStatus,
): boolean {
  if (status === 'lost') return false;
  if (carrier?.manualStatus === true) return true;
  if (status === 'delivered' && saysPartlyAccepted(carrier, rawStatus)) return true;
  return unheardOf(carrier, carrierDeletedAt) !== null && isParcelEnd(status);
}
