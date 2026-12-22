import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { TRACKING_STATUSES } from '../statuses/tracking-statuses';
import type { TrackingStatus } from '../statuses/tracking-statuses';
import views from './views.json';

/** The routes of the tracking page, under the Vendure server. */
export const TRACKING_ROUTES = {
  list: '/orders/tracking',
  counts: '/orders/tracking/counts',
  parcel: '/orders/tracking/:id',
  deliver: '/orders/deliver/:id',
  return: '/orders/return/:id',
} as const;

/** What the payment filter offers; only delivered orders have a payment to follow (D5209). */
export const PAYOUT_FILTERS = ['awaiting', 'paid', 'withdrawn'] as const;
export type PayoutFilter = (typeof PAYOUT_FILTERS)[number];

/** Most values one filter takes. */
const FILTER_MAX_VALUES = 50;
/** URL text lists are comma separated. */
const listOf = <Item extends z.ZodType>(item: Item) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').filter((part) => part !== '') : value),
    z.array(item).max(FILTER_MAX_VALUES),
  );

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
  /** The carrier reports this parcel itself, so nobody sets its stage (422). */
  NOT_MANUAL_CARRIER: 'tracking.not-manual-carrier',
  /** Delivered or returned: nothing moves it again (409). */
  PARCEL_FINISHED: 'tracking.parcel-finished',
  /** The dispatch has not finished yet (409); ask again. */
  PARCEL_BUSY: 'tracking.parcel-busy',
} as const;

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

/** The parcel drawer: the row, the address and note, the history and what the caller may do now. */
export interface TrackingDetail extends TrackingRow {
  readonly address: string | null;
  readonly buyerNote: string | null;
  readonly history: readonly ParcelHistoryEntry[];
  readonly notes: readonly ParcelNote[];
  readonly canUpdateStatus: boolean;
  readonly canDeliver: boolean;
  readonly canUndispatch: boolean;
  readonly canValidate: boolean;
}

/** One history entry of a parcel. `seconds` is how long the stage lasted, null while it is the current one. */
export interface ParcelHistoryEntry {
  readonly status: TrackingStatus | null;
  readonly rawStatus: string | null;
  readonly occurredAt: string;
  readonly source: string;
  readonly seconds: number | null;
}

/** A courier's note. */
export interface ParcelNote {
  readonly text: string;
  readonly driverPhone: string | null;
  readonly occurredAt: string;
}

/** The body of the manual update: every stage but the two final ones, which have their own routes. */
export const parcelStatusBodySchema = z.strictObject({
  trackingStatus: z.enum(TRACKING_STATUSES).exclude(['delivered', 'returned']),
});
