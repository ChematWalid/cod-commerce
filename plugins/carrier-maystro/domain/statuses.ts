import { type ParcelStatusEvent, TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';
import type { OrderHistory } from './answers';
import { ABORTED, SHIPPED } from './constants';

/** Every documented status; null for one whose name and place in the documented flow do not say where the parcel is. */
export const STATUS_TABLE = z
  .array(
    z.strictObject({
      code: z.number().int(),
      name: z.string().min(1),
      status: z.enum(TRACKING_STATUSES).nullable(),
    }),
  )
  .parse(statusesData);

const BY_CODE = new Map(STATUS_TABLE.map((row) => [row.code, row]));

const statusOf = (code: number, wasShipped: boolean): TrackingStatus | null =>
  code === ABORTED && wasShipped ? 'returning' : (BY_CODE.get(code)?.status ?? null);

/**
 * The history of an order as events, oldest first. An aborted order's goods come back only once a driver had them:
 * before that it is a plain cancel, which the contract keeps apart from a return, and nothing is left to ask about.
 */
export function eventsOf(trackingNumber: string, history: OrderHistory): ParcelStatusEvent[] {
  let wasShipped = false;
  return history
    .toSorted((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at))
    .map(({ status: code, created_at: at }, index, { length }) => {
      wasShipped ||= code === SHIPPED;
      const isGone = code === ABORTED && !wasShipped && index === length - 1;
      return {
        trackingNumber,
        status: statusOf(code, wasShipped),
        rawStatus: BY_CODE.get(code)?.name ?? String(code),
        occurredAt: new Date(at).toISOString(),
        eventKey: `${at}|${String(code)}`,
        ...(isGone ? { isGone } : {}),
      };
    });
}
