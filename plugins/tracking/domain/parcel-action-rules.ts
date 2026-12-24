import {
  type ParcelActionKind,
  TERMINAL_TRACKING_STATUSES,
  TRACKING_ACTION_CODES as A,
  TRACKING_ERROR_CODES as C,
  type TrackingRow,
  type TrackingStatus,
} from '@cod/shared';
import type { ActionParcel, ParcelCarrier } from './ports/parcel-actions.port';

/** The stages an action can be asked at; `refresh` has none of its own: any unfinished one. */
const STAGES: Readonly<Partial<Record<ParcelActionKind, readonly TrackingStatus[]>>> = {
  undispatch: ['awaiting-validation', 'to-desk', 'in-desk'],
  validate: ['awaiting-validation'],
};

/** What the carrier must be able to do. */
const NEEDS = { undispatch: 'undispatch', validate: 'validation', refresh: 'polling' } as const;

/** Whether a parcel at `status` is early enough for `kind`. */
export const stageAllows = (kind: ParcelActionKind, status: TrackingStatus | null): boolean =>
  status !== null && (STAGES[kind]?.includes(status) ?? !TERMINAL_TRACKING_STATUSES.includes(status));

/** Whether the order stayed Confirmed though its parcel was delivered, after a fulfilment marked by hand (#636). */
export const orderLeftOpen = (row: Pick<TrackingRow, 'status' | 'trackingStatus'>): boolean =>
  row.trackingStatus === 'delivered' && row.status === 'Confirmed';

/** Why `kind` cannot be asked for the parcel, or null. The order's own status never decides: only the parcel's does. */
export function refusalOf(
  kind: ParcelActionKind,
  parcel: Pick<ActionParcel, 'state' | 'trackingStatus'> | null | undefined,
  carrier: ParcelCarrier | undefined,
): string | null {
  if (parcel?.state === 'dispatching') return C.PARCEL_BUSY;
  if (parcel?.state !== 'dispatched') return C.NOT_FOUND;
  const { trackingStatus } = parcel;
  if (trackingStatus !== null && TERMINAL_TRACKING_STATUSES.includes(trackingStatus)) return C.PARCEL_FINISHED;
  if (carrier?.[NEEDS[kind]] !== true) return A.NOT_SUPPORTED;
  return stageAllows(kind, trackingStatus) ? null : A.STAGE_NOT_ELIGIBLE;
}
