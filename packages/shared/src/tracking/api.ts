import { z } from 'zod';
import { CARRIER_LIMITS } from '../carriers/limits';
import type { ParcelCheck } from '../carriers/order-carrier';
import type { StatusColor } from '../orders/status-colors';
import type { ParcelActionStatus } from '../carriers/parcel-actions';
import type { ExportJobStatus } from '../catalog-import/constants';
import { idSchema } from '../ids/id-schema';
import { CARRIER_TRACKING_STATUSES, TRACKING_STATUSES, type TrackingStatus } from '../statuses/tracking-statuses';
import { commaListOf } from '../text/comma-list';
import views from './views.json';
import type { ReturnKind } from '../events/return-processed';
import { CORRECTED_PARCEL_ENDS, type CorrectedParcelEnd, type ParcelEnd, type ParcelEventSource } from './parcel-event';

/** The routes of the tracking page, under the Vendure server. */
export const TRACKING_ROUTES = {
  list: '/orders/tracking',
  counts: '/orders/tracking/counts',
  export: '/orders/tracking/export',
  parcel: '/orders/tracking/:id',
  deliver: '/orders/deliver/:id',
  return: '/orders/return/:id',
  lost: '/orders/tracking/:id/lost',
  correctEnd: '/orders/tracking/:id/correct-end',
  undispatch: '/orders/undispatch',
  validate: '/orders/validate',
  refresh: '/orders/tracking/refresh',
  labelStatus: '/orders/tracking/label-status',
  labels: '/orders/labels',
  labelJob: '/orders/labels/:id',
  actions: '/orders/tracking/actions/:batchId',
} as const;

/** What the payment filter offers; only delivered orders have a payment to follow (D5209). */
export const PAYOUT_FILTERS = ['awaiting', 'paid', 'withdrawn'] as const;
export type PayoutFilter = (typeof PAYOUT_FILTERS)[number];

/** Most values one filter takes. */
const FILTER_MAX_VALUES = 50;
const RETURNS_REVERSED_MAX = 50;
const listOf = <Item extends z.ZodType>(item: Item) => commaListOf(item, FILTER_MAX_VALUES);

/**
 * The tracking page's own filters; the order filters (`q`, stores, wilayas, assignee, paging) are read by
 * `orderListQuerySchema` from the same query.
 */
export const trackingListQuerySchema = z.object({
  view: z.enum(Object.keys(views) as [keyof typeof views, ...(keyof typeof views)[]]).optional(),
  status: listOf(z.enum(TRACKING_STATUSES)).optional(),
  late: z.preprocess((value) => (value === 'true' || value === '1' ? true : value), z.literal(true)).optional(),
  payout: z.enum(PAYOUT_FILTERS).optional(),
  carrier: listOf(idSchema).optional(),
  dispatchedFrom: z.iso.date().optional(),
  dispatchedTo: z.iso.date().optional(),
});
export type TrackingListQuery = z.output<typeof trackingListQuerySchema>;

/** The stable codes of the tracking routes. */
export const TRACKING_ERROR_CODES = {
  INVALID_INPUT: 'tracking.invalid-input',
  NOT_FOUND: 'tracking.parcel-not-found',
  /** The carrier reports this parcel itself, so nobody sets its stage; only its end, once the login is refused (422). */
  NOT_MANUAL_CARRIER: 'tracking.not-manual-carrier',
  /** Delivered, returned or lost: nothing moves it again (409). */
  PARCEL_FINISHED: 'tracking.parcel-finished',
  /** The order stayed open, and its fulfilments do not hold every unit as delivered (409): they must be put right first. */
  ORDER_NOT_CLOSABLE: 'tracking.order-not-closable',
  ORDER_MARKED_DELIVERED: 'tracking.order-marked-delivered',
  ORDER_NOT_SHIPPED: 'tracking.order-not-shipped',
  LOST_DATE_INVALID: 'tracking.lost-date-invalid',
  END_CHANGED: 'tracking.end-changed',
  END_IS_THE_CARRIERS: 'tracking.end-is-the-carriers',
  CORRECTION_REASON_REQUIRED: 'tracking.correction-reason-required',
  RETURNS_CONTRADICTED: 'tracking.returns-contradicted',
  /** The dispatch, or another request to the carrier, has not finished yet (409); ask again. */
  PARCEL_BUSY: 'tracking.parcel-busy',
  /** Another member's batch or labels, another business's and unknown ones alike (404). */
  BATCH_NOT_FOUND: 'tracking.batch-not-found',
  /** No custom status of the business has that id (404). */
  LABEL_STATUS_NOT_FOUND: 'tracking.label-status-not-found',
  /** An order status, or an inactive label (422). */
  LABEL_STATUS_UNUSABLE: 'tracking.label-status-unusable',
  /** The carrier prints this parcel's label itself, and we cannot fetch it yet (422, D5207). */
  CARRIER_LABEL_UNAVAILABLE: 'tracking.carrier-label-unavailable',
  /** The business has as many label PDFs being made as it may (429); ask again when one is done. */
  LABELS_BUSY: 'tracking.labels-busy',
  /** The PDF could not be made; only a job's `errorCode` says it. */
  LABELS_FAILED: 'tracking.labels-failed',
} as const;

/** Why one order of a parcel request ended otherwise than `done`; {@link TRACKING_ERROR_CODES} apply too. */
export const TRACKING_ACTION_CODES = {
  /** This carrier cannot do it. */
  NOT_SUPPORTED: 'tracking.action-not-supported',
  /** The parcel is past the stages it can be done at. */
  STAGE_NOT_ELIGIBLE: 'tracking.stage-not-eligible',
  CARRIER_REFUSED_CANCEL: 'tracking.carrier-refused-cancel',
  VALIDATION_REFUSED: 'tracking.validation-refused',
} as const;

const orderIds = z
  .array(idSchema)
  .min(1)
  .max(CARRIER_LIMITS.dispatchOrders)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate ids' });

/** The body of the undispatch, validate, refresh and labels requests: the orders' public ids. */
export const parcelActionBodySchema = z.strictObject({ ids: orderIds });

/** The body of `PUT .../label-status`; a null status clears the label. */
export const labelStatusBodySchema = z.strictObject({ ids: orderIds, statusId: idSchema.nullable() });

/** Where one order's request stands; `code` says why it is `refused` or `failed`. */
export interface ParcelActionResult {
  readonly id: string;
  readonly status: ParcelActionStatus;
  readonly code?: string;
}

/** What a request answers, and its poll. `batchId` is null when no carrier has to be waited for. */
export interface ParcelActionBatch {
  readonly batchId: string | null;
  readonly results: readonly ParcelActionResult[];
}

/** The labels PDF a worker makes, polled until `done` or `failed`. */
export interface LabelJobView {
  readonly id: string;
  readonly status: ExportJobStatus;
  /** Once done: a private download link, good until `expiresAt` (ISO 8601); every poll makes a fresh one. */
  readonly file: { readonly url: string; readonly expiresAt: string } | null;
  /**
   * Why it `failed`, one of {@link TRACKING_ERROR_CODES} or `carriers.auth-failed`. With `done`: why some carriers' labels
   * are missing (`carrier-label-unavailable`, `labels-failed` after an outage, `carriers.auth-failed` for a refused
   * login); a page in the PDF names each of them.
   */
  readonly errorCode: string | null;
}

/** One tab's count, capped like the order tabs. */
export interface TrackingViewCount {
  readonly view: string;
  readonly count: number;
  readonly capped: boolean;
}

/** One dispatched order on the tracking page. `id` is the order's public id. */
export interface TrackingRow {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: string;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
  /** The cash the courier collects, whole DZD: the order's total, less the credit on an exchange. */
  readonly total: number;
  readonly products: readonly { readonly label: string | null; readonly quantity: number }[];
  readonly carrier: { readonly name: string; readonly system: string } | null;
  readonly trackingNumber: string | null;
  readonly trackingStatus: TrackingStatus | null;
  readonly rawTrackingStatus: string | null;
  readonly trackingStatusSince: string | null;
  readonly dispatchedAt: string | null;
  readonly late: boolean;
  readonly payoutState: string | null;
  readonly hasCourierNotes: boolean;
  /** Since when the carrier no longer has the parcel, ISO 8601; null while it does. */
  readonly carrierDeletedAt: string | null;
  /** Null when none is set, or when the business does not use label statuses. */
  readonly labelStatus: { readonly id: string; readonly name: string; readonly color: StatusColor } | null;
}

export interface TrackingListPage {
  readonly items: readonly TrackingRow[];
  readonly pageInfo: {
    readonly startCursor: string | null;
    readonly endCursor: string | null;
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
  };
}

/** Why nobody but a member can say how a parcel ended (D5126, D5127). */
export type UnheardReason = 'account-deleted' | 'login-refused' | 'parcel-gone';

/** The parcel drawer: the row, the address and note, the history and what the caller may do now. */
export interface TrackingDetail extends TrackingRow {
  readonly address: string | null;
  readonly buyerNote: string | null;
  /** What the member must check on a parcel taken over (issue 662). */
  readonly check: ParcelCheck | null;
  readonly history: readonly ParcelHistoryEntry[];
  readonly notes: readonly ParcelNote[];
  readonly canUpdateStatus: boolean;
  readonly canDeliver: boolean;
  readonly canReturn: boolean;
  readonly canMarkLost: boolean;
  readonly end: ParcelEndView | null;
  readonly corrections: readonly ParcelEndCorrectionView[];
  /** Why the carrier reports nothing more, so a member may only say how the parcel ended; null while it does. */
  readonly unheard: UnheardReason | null;
  /** The parcel is delivered but its order is still Confirmed: `deliver` brings the order there too (#636). */
  readonly canCloseOrder: boolean;
  readonly canUndispatch: boolean;
  readonly canValidate: boolean;
  readonly canPrint: boolean;
  readonly canRefresh: boolean;
}

/** One history entry of a parcel. `seconds` is how long the stage lasted, null while it is the current one. */
export interface ParcelHistoryEntry {
  readonly status: TrackingStatus | null;
  readonly rawStatus: string | null;
  readonly occurredAt: string;
  readonly source: ParcelEventSource;
  readonly seconds: number | null;
}

/** A courier's note. */
export interface ParcelNote {
  readonly text: string;
  readonly driverPhone: string | null;
  readonly occurredAt: string;
}

/** The body of the manual update: every stage but the ends, which have their own routes. */
export const parcelStatusBodySchema = z.strictObject({
  trackingStatus: z.enum(CARRIER_TRACKING_STATUSES).exclude(['delivered', 'returned']),
});

export const PARCEL_END_REASON_MAX = 500;
const endReason = z.string().trim().min(1).max(PARCEL_END_REASON_MAX);

/** The body of the request that marks a parcel lost: why, and on which day of the business. */
export const lostParcelBodySchema = z.strictObject({
  reason: endReason,
  lostAt: z.iso.date(),
});
export type LostParcelBody = z.output<typeof lostParcelBodySchema>;

const reversedReturns = z
  .array(idSchema)
  .min(1)
  .max(RETURNS_REVERSED_MAX)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate ids' });

/** The body of the request that corrects how a parcel ended; `endId` is the end the member saw. */
export const correctParcelEndBodySchema = z
  .strictObject({
    endId: idSchema,
    to: z.enum(CORRECTED_PARCEL_ENDS),
    reason: endReason.optional(),
    lostAt: z.iso.date().optional(),
    reverseReturnIds: reversedReturns.optional(),
  })
  .refine(({ to, reason, lostAt }) => (to === 'lost' ? reason !== undefined && lostAt !== undefined : true), {
    message: 'a loss needs its reason and its day',
  })
  .refine(({ to, lostAt }) => to === 'lost' || lostAt === undefined, { message: 'only a loss has a day' });
export type CorrectParcelEndBody = z.output<typeof correctParcelEndBodySchema>;
export type CorrectParcelEndInput = z.input<typeof correctParcelEndBodySchema>;

/** A processed return that a correction says never happened, with the units it moved. */
export interface ContradictedReturn {
  readonly id: string;
  readonly kind: ReturnKind;
  readonly restock: number;
  readonly damaged: number;
  readonly missing: number;
}

/** What a member may do about a recorded end: correct it, correct it with a reason, or nothing. */
export type EndCorrectionRight = 'free' | 'with-reason';

/** The end a parcel has now. */
export interface ParcelEndView {
  readonly id: string;
  readonly end: ParcelEnd;
  readonly endedAt: string;
  readonly source: ParcelEventSource;
  readonly reason: string | null;
  readonly isDisputed: boolean;
  readonly correction: EndCorrectionRight | null;
  /** Whether the member may also say that it was lost. */
  readonly mayBeLost: boolean;
}

/** A recorded end that was wrong. `by` names the member; null for the carrier. */
export interface ParcelEndCorrectionView {
  readonly from: ParcelEnd;
  readonly to: CorrectedParcelEnd;
  readonly correctedAt: string;
  readonly source: ParcelEventSource;
  readonly by: string | null;
  readonly note: string | null;
}
