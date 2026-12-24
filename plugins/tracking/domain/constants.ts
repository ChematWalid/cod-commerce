export const PARCEL_EVENT_TABLE = 'parcel_event';
/** Months of `parcel_event` partitions made ahead of the current one, and kept behind it (ADR 0016). */
export const PARCEL_EVENT_PREMAKE_MONTHS = 3;
export const PARCEL_EVENT_RETAIN_MONTHS = 18;
export const PARCEL_EVENT_ARCHIVE_PENDING_REASON = 'parcel_event has no archive yet';

/** A history row is a stage (or a carrier's word for one) or a courier's note. */
export type ParcelEventKind = 'status' | 'note';

/** Label PDFs one business may have waiting or being made; the rest are asked again later (D5217). */
export const OPEN_LABEL_JOBS_MAX = 3;
/** A `queued` label job untouched this long lost its BullMQ job: the reconciler queues it again. */
export const LABEL_JOB_REQUEUE_MS = 2 * 60_000;
/** A `running` one untouched this long is failed. */
export const LABEL_JOB_STALLED_MS = 30 * 60_000;

/** How long one run of a label job may wait, in all, for its turn at the carriers whose labels it fetches. */
export const CARRIER_LABELS_WAIT_MS = 5 * 60_000;

/** The platform meter (ADR 0015). */
export const TRACKING_METER_NAME = 'cod-platform';
/** Labels stay closed sets: a source, an outcome, a request kind, a code or a stage. */
export const TRACKING_METRICS = {
  events: 'parcel_events_total',
  labels: 'parcel_labels_total',
  flaggedLate: 'parcels_flagged_late_total',
  /** Carriers counts the worker's runs under this name; tracking adds those settled in the request. */
  parcelActions: 'parcel_actions_total',
  /** Questions to carriers and the parcels they were about (P5.S5). */
  polls: 'carrier_polls_total',
  polledParcels: 'carrier_polled_parcels_total',
  applyDuration: 'parcel_apply_duration_seconds',
  labelRenderDuration: 'parcel_label_render_duration_seconds',
} as const;
export const TRACKING_SPANS = {
  applyEvent: 'tracking.apply_event',
  undispatch: 'tracking.undispatch',
  labels: 'tracking.labels',
  poll: 'tracking.poll',
} as const;
export const APPLY_DURATION_BUCKETS_S = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];
export const RENDER_DURATION_BUCKETS_S = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
