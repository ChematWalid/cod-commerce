import { NOT_SHIPPED_DETAIL, OUTDATED_DETAIL } from './constants';
import type { ParcelRecord } from './parcel';
import { type CodOrderState, isParcelEnd, type ParcelCheck, type ParcelEnd } from '@cod/shared';

const AGREEING: Readonly<Record<ParcelEnd, readonly CodOrderState[]>> = {
  delivered: ['Delivered'],
  returned: ['Returned'],
  lost: ['Returned', 'Cancelled'],
};

/**
 * True when the parcel is final and the order did not follow, as after a hand move in Vendure (P5.S2), or when the
 * carrier says it ended otherwise than a member said (D5126).
 */
export function orderDisagrees(
  { trackingStatus, disputedAt }: Pick<ParcelRecord, 'trackingStatus' | 'disputedAt'>,
  orderStatus: string | undefined,
): boolean {
  if (disputedAt !== null) return true;
  if (orderStatus === undefined || trackingStatus === null || !isParcelEnd(trackingStatus)) return false;
  return !AGREEING[trackingStatus].some((status) => status === orderStatus);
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
