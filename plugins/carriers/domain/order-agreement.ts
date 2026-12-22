import type { CodOrderState, TrackingStatus } from '@cod/shared';

/** The order status each final parcel stage should have brought. */
const EXPECTED: Partial<Record<TrackingStatus, CodOrderState>> = { delivered: 'Delivered', returned: 'Returned' };

/** True when the parcel is final and the order did not follow, as after a hand move in Vendure (P5.S2). */
export function orderDisagrees(trackingStatus: TrackingStatus | null, orderStatus: string | undefined): boolean {
  const expected = trackingStatus === null ? undefined : EXPECTED[trackingStatus];
  return expected !== undefined && orderStatus !== undefined && orderStatus !== expected;
}
