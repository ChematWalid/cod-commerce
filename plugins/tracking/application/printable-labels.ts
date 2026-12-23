import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { ParcelLabel } from '../domain/labels/label-model';
import type { LabelledParcel, LabelReads } from '../domain/ports/labels.port';
import type { ReachedOrders } from '../domain/ports/parcel-actions.port';

function printable(parcel: LabelledParcel | undefined): ParcelLabel {
  if (parcel === undefined) throw new TrackingRefusalError(C.NOT_FOUND);
  if (parcel.dispatching) throw new TrackingRefusalError(C.PARCEL_BUSY);
  // shortcut: a carrier's own label is refused, until P5.S4 fetches and merges them in the label job (D5207)
  if (parcel.carrierPrints) throw new TrackingRefusalError(C.CARRIER_LABEL_UNAVAILABLE);
  return parcel.label;
}

/**
 * Our own labels of `ids`, in that order, all or none (D5207).
 *
 * @throws {TrackingRefusalError} when an order is out of reach, has no dispatched parcel, or its carrier prints.
 */
export async function printableLabels(
  reads: LabelReads,
  reached: ReachedOrders,
  ids: readonly string[],
): Promise<ParcelLabel[]> {
  if ((await reached.of(ids)).size !== ids.length) throw new TrackingRefusalError(C.NOT_FOUND);
  const parcels = await reads.of(reached.scope, ids);
  return ids.map((id) => printable(parcels.get(id)));
}
