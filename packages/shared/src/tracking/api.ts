import { z } from 'zod';
import { CARRIER_LIMITS } from '../carriers/limits';
import type { ParcelCheck } from '../carriers/order-carrier';
import type { StatusColor } from '../orders/status-colors';
import type { ParcelActionStatus } from '../carriers/parcel-actions';
import type { ExportJobStatus } from '../catalog-import/constants';
import { idSchema } from '../ids/id-schema';
import type { PermissionKey } from '../permissions/catalog';
import { CARRIER_TRACKING_STATUSES, TRACKING_STATUSES, type TrackingStatus } from '../statuses/tracking-statuses';
import { commaListOf } from '../text/comma-list';
import views from './views.json';
import type { ParcelEndCorrectionView, ParcelEndView } from './parcel-end-api';
import type { ParcelEventSource } from './parcel-event';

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

export const PAYOUT_AWAITING = 'awaiting';
/** What a recorded payout leaves on an order: `withdrawn` when the money went into a wallet, else `paid`. */
export const PAYOUT_STATES = ['paid', 'withdrawn'] as const;
export type PayoutState = (typeof PAYOUT_STATES)[number];
/** What the payment filter offers: only an order whose parcel ended with cash has a payment to follow (D5209). */
export const PAYOUT_FILTERS = [PAYOUT_AWAITING, ...PAYOUT_STATES] as const;
export type PayoutFilter = (typeof PAYOUT_FILTERS)[number];

/** What the payout of an order needs, on every store of the business (D6342). */
export const PAYOUT_PERMISSION = 'finance.carrier-cash.view' satisfies PermissionKey;

/** Most values one filter takes. */
const FILTER_MAX_VALUES = 50;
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
  /** The cash the courier collects, or really collected once the parcel ended with cash, whole DZD. */
  readonly total: number;
  readonly orderTotal: number;
  readonly isPartlyAccepted?: true;
  readonly products: readonly { readonly label: string | null; readonly quantity: number }[];
  readonly carrier: { readonly name: string; readonly system: string } | null;
  readonly trackingNumber: string | null;
  readonly trackingStatus: TrackingStatus | null;
  readonly rawTrackingStatus: string | null;
  /** The carrier's present word is that the buyer kept only part, and what they kept is not recorded yet. */
  readonly saysPartlyAccepted: boolean;
  readonly trackingStatusSince: string | null;
  readonly dispatchedAt: string | null;
  readonly late: boolean;
  /** Null while the carrier holds no cash of the order; absent for who lacks {@link PAYOUT_PERMISSION}. */
  readonly payoutState?: PayoutFilter | null;
  readonly hasCourierNotes: boolean;
  /** Since when the carrier no longer has the parcel, ISO 8601; null while it does. */
  readonly carrierDeletedAt: string | null;
  /** Null when none is set, or when the business does not use label statuses. */
  readonly labelStatus: { readonly id: string; readonly name: string; readonly color: StatusColor } | null;
}

export interface TrackingListPage {
  readonly items: readonly TrackingRow[];
  /** Whether the caller holds {@link PAYOUT_PERMISSION} on every store, so the rows and the filter tell payouts. */
  readonly showsPayout: boolean;
  readonly pageInfo: {
    readonly startCursor: string | null;
    readonly endCursor: string | null;
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
  };
}

/** Why nobody but a member can say how a parcel ended (D5126, D5127). */
export type UnheardReason = 'account-deleted' | 'login-refused' | 'parcel-gone' | 'carrier-silent';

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
  readonly canRecordAcceptance: boolean;
  /** The cash collected once what the buyer kept or paid is recorded, whole DZD; null before. */
  readonly acceptance: { readonly cash: number } | null;
  readonly end: ParcelEndView | null;
  readonly corrections: readonly ParcelEndCorrectionView[];
  readonly isEndRepeated: boolean;
  /** Why the carrier reports nothing more, so a member may only say how the parcel ended; null while it does. */
  readonly unheard: UnheardReason | null;
  /** For how many days the carrier answered nothing; null unless `unheard` is `carrier-silent`. */
  readonly silentDays: number | null;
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
