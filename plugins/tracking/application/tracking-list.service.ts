import {
  isParcelEnd,
  ORDER_COUNT_CAP,
  type OrderListQuery,
  TRACKING_ERROR_CODES,
  TRACKING_VIEW_STATUSES,
  type TrackingDetail,
  trackingFilterOf,
  type TrackingListPage,
  type TrackingListQuery,
  type TrackingStatus,
  type TrackingView,
  type TrackingViewCount,
} from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import { orderLeftOpen, stageAllows } from '../domain/parcel-action-rules';
import { movesByHand, unheardOf } from '../domain/hand-moves';
import { historyOf, notesOf } from '../domain/history';
import type { TrackedOrder, TrackedSearch, TrackingGrants, TrackingReads } from '../domain/ports/tracking-reads.port';
import { correctionViewsOf, endRepeated, endViewOf } from './parcel-end-view';

const searchOf = (orders: OrderListQuery, query: TrackingListQuery): TrackedSearch => ({
  orders,
  tracking: trackingFilterOf(query, orders.q),
});

/** What the member may ask of the carrier; nothing once the account is deleted. */
function asksOf({ row, capabilities }: TrackedOrder, grants: TrackingGrants) {
  const status = row.trackingStatus;
  return {
    canUndispatch: grants.dispatch && capabilities.undispatch && stageAllows('undispatch', status),
    canValidate: grants.dispatch && capabilities.validation && stageAllows('validate', status),
    canRefresh: grants.refresh && !capabilities.accountDeleted,
  };
}

const NO_PARCEL = { carrierDeletedAt: null, reopenedAt: null, rawStatus: null } as const;

function movesOf({ row, capabilities, parcel }: TrackedOrder) {
  const { trackingStatus } = row;
  if (trackingStatus === null || isParcelEnd(trackingStatus))
    return { mayMove: () => false, isOpen: false, unheard: null };
  const { carrierDeletedAt, reopenedAt, rawStatus } = parcel ?? NO_PARCEL;
  const isReopened = reopenedAt !== null;
  const mayMove = (to: TrackingStatus): boolean =>
    movesByHand(capabilities, { carrierDeletedAt, rawStatus }, to) || (isReopened && isParcelEnd(to));
  return { mayMove, isOpen: true, unheard: unheardOf(capabilities, carrierDeletedAt) };
}

function mayHoldAcceptance({ row: { status, trackingStatus }, parcel, acceptance }: TrackedOrder): boolean {
  if (acceptance !== null) return false;
  if (trackingStatus === 'delivered' || trackingStatus === 'returned') return true;
  return parcel === null && status === 'Delivered';
}

/** What the drawer offers: the carrier must allow it, the parcel must be at a stage for it and the member permitted. */
function offers(order: TrackedOrder, grants: TrackingGrants) {
  const { row } = order;
  const { mayMove, isOpen, unheard } = movesOf(order);
  return {
    canUpdateStatus: mayMove('in-transit') && grants.update,
    canDeliver: mayMove('delivered') && grants.deliver,
    canReturn: mayMove('returned') && grants.update,
    canMarkLost: isOpen && grants.markLost && (row.status === 'Shipped' || row.status === 'Cancelled'),
    unheard,
    canRecordAcceptance: grants.recordAcceptance && mayHoldAcceptance(order),
    canCloseOrder: orderLeftOpen(row) && grants.deliver,
    canPrint: grants.print,
    ...asksOf(order, grants),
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
    const [history, ends, grants] = await Promise.all([
      this.reads.history(ctx, codOrderId),
      this.reads.ends(ctx, codOrderId),
      this.reads.grants(ctx, found.row),
    ]);
    return {
      ...found.row,
      ...found.text,
      check: found.check,
      acceptance: found.acceptance,
      history: historyOf(history),
      notes: notesOf(history),
      end: endViewOf(found, ends, grants),
      corrections: correctionViewsOf(ends),
      isEndRepeated: endRepeated(found),
      ...offers(found, grants),
    };
  }
}
