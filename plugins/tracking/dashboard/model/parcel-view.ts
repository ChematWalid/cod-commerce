import {
  isParcelEnd,
  type ParcelActionKind,
  type ParcelActionResult,
  type TrackingRow,
  type TrackingStatus,
} from '@cod/shared';

/** The drawer's stepper, in order; a parcel sits on one of them. */
export const STEPS = [
  'tracking.step-awaiting-validation',
  'tracking.step-in-transit',
  'tracking.step-out-for-delivery',
  'tracking.step-delivered',
] as const;

const STEP_OF_STATUS: Readonly<Record<TrackingStatus, number>> = {
  'awaiting-validation': 0,
  'to-desk': 1,
  'in-desk': 1,
  'in-transit': 1,
  'arrived-at-province': 1,
  'out-for-delivery': 2,
  // Held or failed attempts and the way back are still on the road; the status text says which.
  suspended: 1,
  'delivery-failed': 2,
  returning: 1,
  delivered: 3,
  returned: 3,
  lost: 3,
};

/** Since when the carrier has no such parcel, while that still matters: one that ended needs nobody to look. */
export const goneSince = ({
  trackingStatus,
  carrierDeletedAt,
}: Pick<TrackingRow, 'trackingStatus' | 'carrierDeletedAt'>): string | null =>
  trackingStatus !== null && isParcelEnd(trackingStatus) ? null : carrierDeletedAt;

export const stepOf = (status: TrackingStatus): number => STEP_OF_STATUS[status];

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type Duration =
  | { readonly unit: 'days'; readonly days: number; readonly hours: number }
  | { readonly unit: 'hours'; readonly hours: number; readonly minutes: number }
  | { readonly unit: 'minutes'; readonly minutes: number };

/** How long a stage lasted, in its two largest units. */
export function durationOf(seconds: number): Duration {
  const days = Math.floor(seconds / DAY);
  const hours = Math.floor((seconds % DAY) / HOUR);
  const minutes = Math.floor((seconds % HOUR) / MINUTE);
  if (days > 0) return { unit: 'days', days, hours };
  return hours > 0 ? { unit: 'hours', hours, minutes } : { unit: 'minutes', minutes };
}

/** Whether the carrier gave the order's parcel back: it is on the tracking page no more. */
export const isTakenBack = (
  run: { readonly kind: ParcelActionKind; readonly results: readonly ParcelActionResult[] | undefined } | null,
  orderId: string,
): boolean =>
  run?.kind === 'undispatch' && (run.results?.some(({ id, status }) => id === orderId && status === 'done') ?? false);

/** The request's answer, each order replaced by what the poll says of it since. */
export function mergeResults(
  posted: readonly ParcelActionResult[],
  polled: readonly ParcelActionResult[],
): ParcelActionResult[] {
  const byId = new Map(polled.map((result) => [result.id, result]));
  return posted.map((result) => byId.get(result.id) ?? result);
}
