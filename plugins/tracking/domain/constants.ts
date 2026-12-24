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

/**
 * How long one run of a label job may wait, in all, for its turn at the carriers whose labels it fetches: twice what the
 * slowest carrier's rate asks for that many (Ecotrack, about 3 s a label), and a minute for others who use the rate.
 */
export const carrierLabelsWaitMs = (labels: number): number => 60_000 + labels * 6_000;

const KIB = 1_024;
const MIB = KIB * KIB;
/** The largest carrier label we print: an A6 page with its fonts and a logo is some hundred KiB, a scanned one less than 1 MiB. */
export const CARRIER_LABEL_BYTES_MAX = 1.5 * MIB;
/** What the carrier labels of one job may weigh together, a hundred of 245 KiB: held in memory (docs/ops/capacity.md). */
export const CARRIER_LABELS_BYTES_MAX = 24 * MIB;
/** The most pages one carrier label has: a copy for the buyer, the courier and the desk, with room. */
export const CARRIER_LABEL_PAGES_MAX = 6;
/** What one carrier label may unpack to while its structure is read. Pictures and fonts are not unpacked. */
export const CARRIER_LABEL_UNPACKED_BYTES_MAX = 16 * MIB;
/** The heap of the process that reads the carriers' labels (docs/ops/capacity.md). */
export const LABEL_JOIN_HEAP_MB = 128;
/** The largest PDF of one job that process may answer: the carriers' labels and our own pages. */
export const LABEL_JOIN_ANSWER_BYTES_MAX = CARRIER_LABELS_BYTES_MAX + 10 * MIB;
/** How long that process may take for a whole job. */
export const LABEL_JOIN_MS = 60_000;
/** When a job was too much for it: how long it may take for one label, and in all to print the job without the worst. */
export const LABEL_JOIN_ALONE_MS = 15_000;
export const LABEL_RESCUE_MS = 5 * 60_000;

const KIB = 1_024;
const MIB = KIB * KIB;
/** The largest carrier label we print: an A6 page with its fonts and a logo is some hundred KiB, a scanned one less than 1 MiB. */
export const CARRIER_LABEL_BYTES_MAX = 1.5 * MIB;
/** What the carrier labels of one job may weigh together: a hundred ordinary ones, held in memory at once. */
export const CARRIER_LABELS_BYTES_MAX = 30 * MIB;
/** The most pages one carrier label has: a copy for the buyer, the courier and the desk, with room. */
export const CARRIER_LABEL_PAGES_MAX = 6;
/** What one carrier label may unpack to while its structure is read. Pictures and fonts are not unpacked. */
export const CARRIER_LABEL_UNPACKED_BYTES_MAX = 16 * MIB;
/** The heap of the process that reads the carriers' labels (docs/ops/capacity.md). */
export const LABEL_JOIN_HEAP_MB = 128;
/** The largest PDF of one job that process may answer: the carriers' labels and our own pages. */
export const LABEL_JOIN_ANSWER_BYTES_MAX = 2 * CARRIER_LABELS_BYTES_MAX;
/** How long that process may take for a whole job. */
export const LABEL_JOIN_MS = 60_000;
/** When a job was too much for it: how long it may take for one label, and in all to print the job without the worst. */
export const LABEL_JOIN_ALONE_MS = 15_000;
export const LABEL_RESCUE_MS = 5 * 60_000;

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
