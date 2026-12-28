import { BUSINESS_TIME_ZONE, type CodOrderState, dayRangeIn, type ParcelEventOutcome } from '@cod/shared';

export interface ParcelLoss {
  readonly reason: string;
  readonly lostAt: Date;
}

export function lostAtOf(day: string, now: Date): Date | null {
  const { from, before } = dayRangeIn(day, day, BUSINESS_TIME_ZONE);
  if (from === undefined || before === undefined || from > now) return null;
  return new Date(Math.min(before.getTime() - 1, now.getTime()));
}

export function lossRefusalOf(
  { status, dispatchedAt }: { readonly status: CodOrderState | null; readonly dispatchedAt: Date | null },
  lostAt: Date,
): ParcelEventOutcome | null {
  if (status === 'Delivered') return 'order-delivered';
  if (status !== 'Shipped' && status !== 'Cancelled') return 'order-not-shipped';
  return dispatchedAt !== null && lostAt < dispatchedAt ? 'before-dispatch' : null;
}
