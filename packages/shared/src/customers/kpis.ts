import { CUSTOMER_FINISHED_GROUPS, type CustomerStatusGroup } from './definitions';

/** A customer's counters as the projection keeps them, business-wide (D4700); `spent` counts delivered orders only. */
export interface CustomerCounters {
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  /** Sum of the delivered orders' totals, in whole DZD. */
  readonly spent: number;
  readonly lastReturnedAt: string | null;
}

/** The detail page's KPI tiles: Orders (N in progress), Delivered x of y (% of finished), Returned (last on), Spent. */
export interface CustomerKpis {
  readonly orders: { readonly count: number; readonly inProgress: number };
  readonly delivered: { readonly count: number; readonly of: number; readonly percent: number | null };
  readonly returned: { readonly count: number; readonly lastAt: string | null };
  readonly spent: number;
}

const PERCENT = 100;

const countOf = (counters: CustomerCounters, group: CustomerStatusGroup): number =>
  ({
    inProgress: counters.inProgressCount,
    delivered: counters.deliveredCount,
    returned: counters.returnedCount,
    cancelled: counters.canceledCount,
  })[group];

/** The KPIs of `counters`; the delivered percent is of the finished orders, `null` while none is finished. */
export function kpisOf(counters: CustomerCounters): CustomerKpis {
  const finished = CUSTOMER_FINISHED_GROUPS.reduce((sum, group) => sum + countOf(counters, group), 0);
  return {
    orders: { count: counters.ordersCount, inProgress: counters.inProgressCount },
    delivered: {
      count: counters.deliveredCount,
      of: finished,
      percent: finished === 0 ? null : Math.round((counters.deliveredCount * PERCENT) / finished),
    },
    returned: { count: counters.returnedCount, lastAt: counters.lastReturnedAt },
    spent: counters.spent,
  };
}
