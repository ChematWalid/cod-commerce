import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { LabelledParcel, LabelReads } from '../domain/ports/labels.port';
import type { ReachedOrders } from '../domain/ports/parcel-actions.port';

function printable(parcel: LabelledParcel | undefined): LabelledParcel {
  if (parcel === undefined) throw new TrackingRefusalError(C.NOT_FOUND);
  if (parcel.dispatching) throw new TrackingRefusalError(C.PARCEL_BUSY);
  return parcel;
}

/**
 * The parcels of `ids` with their labels, in that order, all or none.
 *
 * @throws {TrackingRefusalError} when an order is out of reach or has no dispatched parcel.
 */
export async function printableLabels(
  reads: LabelReads,
  reached: ReachedOrders,
  ids: readonly string[],
): Promise<LabelledParcel[]> {
  if ((await reached.of(ids)).size !== ids.length) throw new TrackingRefusalError(C.NOT_FOUND);
  const parcels = await reads.of(reached.scope, ids);
  return ids.map((id) => printable(parcels.get(id)));
}
