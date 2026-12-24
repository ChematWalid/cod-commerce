import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { ParcelLabel } from '../domain/labels/label-model';
import type { CarrierLabelRef, LabelledParcel, LabelReads } from '../domain/ports/labels.port';
import type { ReachedOrders } from '../domain/ports/parcel-actions.port';

function printable(parcel: LabelledParcel | undefined): ParcelLabel | CarrierLabelRef {
  if (parcel === undefined) throw new TrackingRefusalError(C.NOT_FOUND);
  if (parcel.dispatching) throw new TrackingRefusalError(C.PARCEL_BUSY);
  return parcel.carrierLabel ?? parcel.label;
}

/**
 * The labels of `ids`, in that order, all or none: ours, or where to fetch the carrier's (D5207).
 *
 * @throws {TrackingRefusalError} when an order is out of reach or has no dispatched parcel.
 */
export async function printableLabels(
  reads: LabelReads,
  reached: ReachedOrders,
  ids: readonly string[],
): Promise<(ParcelLabel | CarrierLabelRef)[]> {
  if ((await reached.of(ids)).size !== ids.length) throw new TrackingRefusalError(C.NOT_FOUND);
  const parcels = await reads.of(reached.scope, ids);
  return ids.map((id) => printable(parcels.get(id)));
}
