export const PARCEL_EVENT_TABLE = 'parcel_event';
/** Months of `parcel_event` partitions made ahead of the current one, and kept behind it (ADR 0016). */
export const PARCEL_EVENT_PREMAKE_MONTHS = 3;
export const PARCEL_EVENT_RETAIN_MONTHS = 18;
export const PARCEL_EVENT_ARCHIVE_PENDING_REASON = 'parcel_event has no archive yet';

/** A history row is a stage (or a carrier's word for one) or a courier's note. */
export type ParcelEventKind = 'status' | 'note';
