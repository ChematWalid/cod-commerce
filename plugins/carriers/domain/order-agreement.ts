import { DISPUTED_DETAIL, NOT_SHIPPED_DETAIL, OUTDATED_DETAIL } from './constants';
import type { ParcelRecord } from './parcel';
import type { CodOrderState, ParcelCheck, TrackingStatus } from '@cod/shared';

/** The order status each final parcel stage should have brought. */
const EXPECTED: Partial<Record<TrackingStatus, CodOrderState>> = { delivered: 'Delivered', returned: 'Returned' };

/**
 * True when the parcel is final and the order did not follow, as after a hand move in Vendure (P5.S2), or when the
 * carrier says it ended otherwise than a member said (D5126).
 */
export function orderDisagrees(
  { trackingStatus, reasonDetail }: Pick<ParcelRecord, 'trackingStatus' | 'reasonDetail'>,
  orderStatus: string | undefined,
): boolean {
  if (reasonDetail === DISPUTED_DETAIL) return true;
  const expected = trackingStatus === null ? undefined : EXPECTED[trackingStatus];
  return expected !== undefined && orderStatus !== undefined && orderStatus !== expected;
}

/** What a member must check on a dispatched parcel that was taken over (issue 662). */
export function parcelCheckOf({
  state,
  reasonDetail,
}: Pick<ParcelRecord, 'state' | 'reasonDetail'>): ParcelCheck | null {
  if (state !== 'dispatched') return null;
  if (reasonDetail === OUTDATED_DETAIL) return 'amountUnsure';
  return reasonDetail === NOT_SHIPPED_DETAIL ? 'orderNotShipped' : null;
}
