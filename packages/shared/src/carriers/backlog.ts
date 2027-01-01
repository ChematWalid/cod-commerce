/**
 * The dispatch backlog as `platform-metrics` reads it (P5.S1): carriers provides it under
 * {@link DISPATCH_BACKLOG_SOURCE} and the metrics plugin looks it up by that token, so neither imports the other.
 */
export interface DispatchBacklogSource {
  /** Since when the oldest parcel still `dispatching` has been so, across businesses; null when none is. */
  oldestDispatchingAt(): Promise<Date | null>;
  /** Since when the oldest parcel request still open (undispatch, validate, refresh) has been so; null when none is. */
  oldestOpenActionAt(): Promise<Date | null>;
  /** The parcels nobody knows the carrier to have or not, and since when the oldest of an open order has been so. */
  parcelsInDoubt(): Promise<{ readonly count: number; readonly oldestAt: Date | null }>;
  /** The parcels a carrier was found to have that no order follows. */
  parcelsNotAdopted(): Promise<number>;
  /** The parcels still `dispatching` past the time by which they should have shipped (`accepted`) or ended. */
  parcelsOverdue(): Promise<{ readonly accepted: number; readonly notAccepted: number }>;
}

/** Injection token of the {@link DispatchBacklogSource}. */
export const DISPATCH_BACKLOG_SOURCE = 'DispatchBacklogSource';
