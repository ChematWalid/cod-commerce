import { nameKey, CARRIER_TRACKING_STATUSES, type CarrierTrackingStatus } from '@cod/shared';
import { z } from 'zod';
import statusesData from '../data/statuses.json';

const raws = z.array(z.string().min(1));
const mapped = z.partialRecord(z.enum(CARRIER_TRACKING_STATUSES), raws);

/** Every state the official docs name by its slug, and the situations of a delivery that say how it went. */
export const STATUS_TABLE = z
  .strictObject({ states: mapped, unmappedStates: raws, deliverySituations: mapped })
  .parse(statusesData);

const statusesBy = (table: z.output<typeof mapped>): ReadonlyMap<string, CarrierTrackingStatus> =>
  new Map(
    CARRIER_TRACKING_STATUSES.flatMap((status) =>
      (table[status] ?? []).map((raw): [string, CarrierTrackingStatus] => [nameKey(raw), status]),
    ),
  );
const STATUS_OF = statusesBy(STATUS_TABLE.states);
const SITUATION_OF = statusesBy(STATUS_TABLE.deliverySituations);

/**
 * Where a parcel in this state is; null for one we do not map or do not know. On its way back (`isReturn`) a parcel
 * passes the same states: it is then returning, never delivered, and only then does "taken by the merchant" end it.
 */
export function trackingStatusOf(state: string, isReturn: boolean): CarrierTrackingStatus | null {
  const status = STATUS_OF.get(nameKey(state)) ?? null;
  if (status === 'returned') return isReturn ? 'returned' : null;
  if (!isReturn || status === null) return status;
  return status === 'delivered' ? null : 'returning';
}

/** Whether the parcel waits for the merchant to say it is ready; null when we do not know its state. */
export function isWaiting(state: string): boolean | null {
  const status = STATUS_OF.get(nameKey(state));
  if (status !== undefined) return status === 'awaiting-validation';
  return STATUS_TABLE.unmappedStates.includes(state) ? false : null;
}

/**
 * What a situation says of a parcel that is out for delivery; null for any other, which is only a note: the same names
 * are used while the carrier phones the buyer before anything is shipped.
 */
export const situationStatusOf = (
  situation: string,
  stateStatus: CarrierTrackingStatus | null,
): CarrierTrackingStatus | null =>
  stateStatus === 'out-for-delivery' ? (SITUATION_OF.get(nameKey(situation)) ?? null) : null;
