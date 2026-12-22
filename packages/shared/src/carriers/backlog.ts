/**
 * The dispatch backlog as `platform-metrics` reads it (P5.S1): carriers provides it under
 * {@link DISPATCH_BACKLOG_SOURCE} and the metrics plugin looks it up by that token, so neither imports the other.
 */
export interface DispatchBacklogSource {
  /** Since when the oldest parcel still `dispatching` has been so, across businesses; null when none is. */
  oldestDispatchingAt(): Promise<Date | null>;
}

/** Injection token of the {@link DispatchBacklogSource}. */
export const DISPATCH_BACKLOG_SOURCE = 'DispatchBacklogSource';
