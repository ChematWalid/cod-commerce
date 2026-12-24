import { BUSINESS_TIME_ZONE, dateTimeOf, type OrderExportRow } from '@cod/shared';
import {
  type DeliveryFacts,
  type ExportColumnKey,
  type OrderExportCell,
  type OrderExportSource,
  orderExportRowOf,
} from './order-export';

const DAY_MS = 86_400_000;

const timeOf = (at: Date | null | undefined): string => (at ? dateTimeOf(at, BUSINESS_TIME_ZONE) : '');

/** Whole days the parcel has been at its stage; none once it is over. */
function daysInStageOf({ tracking }: OrderExportSource, now: Date): OrderExportCell {
  const since = tracking?.trackingStatusSince ?? tracking?.dispatchedAt;
  const isOver = tracking?.trackingStatus === 'delivered' || tracking?.trackingStatus === 'returned';
  return since && !isOver ? Math.floor((now.getTime() - since.getTime()) / DAY_MS) : '';
}

/** A delivered order nobody paid out yet is awaiting its payment (D5209), unless its courier collected nothing. */
function payoutOf({ tracking, collect }: OrderExportSource): string {
  return tracking?.payoutState ?? (tracking?.trackingStatus === 'delivered' && collect > 0 ? 'awaiting' : '');
}

const NOT_DISPATCHED = { carrierAccountId: null, trackingStatus: null };

/** The parcel's columns, empty for what the order has not reached. */
function parcelCellsOf({ tracking }: OrderExportSource) {
  const facts: DeliveryFacts = tracking ?? NOT_DISPATCHED;
  return {
    trackingNumber: facts.trackingNumber ?? '',
    trackingStatus: facts.trackingStatus ?? '',
    carrierLabel: facts.rawTrackingStatus ?? '',
    dispatchedAt: timeOf(facts.dispatchedAt),
    deliveredAt: timeOf(facts.deliveredAt),
    late: facts.lateSince ? 'yes' : 'no',
  };
}

/** Every column of one dispatched order; `carrier` is its account's name. */
export function deliveryExportRowOf(
  source: OrderExportSource,
  carrier: string,
  now: Date,
): Readonly<Record<ExportColumnKey, OrderExportCell>> {
  const order: OrderExportRow = orderExportRowOf(source);
  return {
    ...order,
    ...parcelCellsOf(source),
    carrier,
    daysInStage: daysInStageOf(source, now),
    payoutState: payoutOf(source),
  };
}
