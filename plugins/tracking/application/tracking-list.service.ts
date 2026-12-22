import {
  BUSINESS_TIME_ZONE,
  dayRangeIn,
  ORDER_COUNT_CAP,
  type OrderListQuery,
  TERMINAL_TRACKING_STATUSES,
  TRACKING_ERROR_CODES,
  TRACKING_VIEW_STATUSES,
  type TrackingDetail,
  type TrackingListPage,
  type TrackingListQuery,
  type TrackingView,
  type TrackingViewCount,
} from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import { historyOf, notesOf } from '../domain/history';
import type { TrackedOrder, TrackedSearch, TrackingGrants, TrackingReads } from '../domain/ports/tracking-reads.port';

const UNDISPATCHABLE = new Set(['awaiting-validation', 'to-desk', 'in-desk']);

function searchOf(orders: OrderListQuery, query: TrackingListQuery): TrackedSearch {
  const viewed = query.view === undefined ? null : TRACKING_VIEW_STATUSES[query.view];
  const { from, before } = dayRangeIn(query.dispatchedFrom, query.dispatchedTo, BUSINESS_TIME_ZONE);
  return {
    orders,
    tracking: {
      statusSets: [viewed, query.status].filter((set) => set !== null && set !== undefined),
      late: query.late,
      payout: query.payout,
      carrierAccountIds: query.carrier,
      dispatchedFrom: from,
      dispatchedBefore: before,
      number: orders.q,
    },
  };
}

/** What the drawer offers: the carrier must allow it, the parcel must be at a stage for it and the member permitted. */
function offers({ row, capabilities }: TrackedOrder, grants: TrackingGrants) {
  const status = row.trackingStatus;
  const open = status !== null && !TERMINAL_TRACKING_STATUSES.includes(status);
  const manual = capabilities.manualStatus && open;
  return {
    canUpdateStatus: manual && grants.update,
    canDeliver: manual && grants.deliver,
    canUndispatch: grants.dispatch && capabilities.undispatch && UNDISPATCHABLE.has(status ?? ''),
    canValidate: grants.dispatch && capabilities.validation && status === 'awaiting-validation',
  };
}

/** The tracking page: its list, its tabs' counts and one parcel's drawer. */
export class TrackingListService<Ctx> {
  constructor(private readonly reads: TrackingReads<Ctx>) {}

  page(ctx: Ctx, orders: OrderListQuery, query: TrackingListQuery): Promise<TrackingListPage> {
    return this.reads.page(ctx, searchOf(orders, query));
  }

  /** Every tab's count within the other filters, each read no further than the cap. */
  counts(ctx: Ctx, orders: OrderListQuery, query: TrackingListQuery): Promise<TrackingViewCount[]> {
    const views = Object.keys(TRACKING_VIEW_STATUSES) as TrackingView[];
    return Promise.all(
      views.map(async (view) => {
        const found = await this.reads.count(ctx, searchOf(orders, { ...query, view }), ORDER_COUNT_CAP + 1);
        return { view, count: Math.min(found, ORDER_COUNT_CAP), capped: found > ORDER_COUNT_CAP };
      }),
    );
  }

  /** @throws {TrackingRefusalError} `parcel-not-found` for an order out of reach or not at a carrier. */
  async detail(ctx: Ctx, codOrderId: string): Promise<TrackingDetail> {
    const found = await this.reads.one(ctx, codOrderId);
    if (found === null) throw new TrackingRefusalError(TRACKING_ERROR_CODES.NOT_FOUND);
    const [history, grants] = await Promise.all([
      this.reads.history(ctx, codOrderId),
      this.reads.grants(ctx, found.row.storeId),
    ]);
    return {
      ...found.row,
      ...found.text,
      history: historyOf(history),
      notes: notesOf(history),
      ...offers(found, grants),
    };
  }
}
