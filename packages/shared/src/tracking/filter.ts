import { BUSINESS_TIME_ZONE, dayRangeIn } from '../time';
import type { TrackingListQuery } from './api';
import views from './views.json';

/** The tracking page's query as the order list reads it: each status set narrows on its own, days are business days. */
export function trackingFilterOf(query: TrackingListQuery, number?: string) {
  const viewed = query.view === undefined ? null : (views[query.view] as TrackingListQuery['status'] | null);
  const { from, before } = dayRangeIn(query.dispatchedFrom, query.dispatchedTo, BUSINESS_TIME_ZONE);
  return {
    statusSets: [viewed, query.status].filter((set) => set !== null && set !== undefined),
    late: query.late,
    payout: query.payout,
    carrierAccountIds: query.carrier,
    dispatchedFrom: from,
    dispatchedBefore: before,
    number,
  };
}
