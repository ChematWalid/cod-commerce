import { apiStatusOf, ORDER_LIST_TABS, type OrderListTab, type OrderStatus } from '@cod/shared';
import { COD_ORDER_STATUSES } from './constants';
import type { CodOrderStatus } from './rows';

/*
 * The order list's tab counts (D4213): every store the caller sees whole is summed from `order_counter`, never a
 * `COUNT(*)`; a store the caller sees only their assigned rows of adds a count bounded by the cap (D3446).
 */

/** One `order_counter` row: how many orders of one store sit in one status. */
export interface CodOrderCounterRow {
  readonly status: CodOrderStatus;
  readonly count: number;
}

/** A tab's count; `capped` when the bounded part reached the cap, so the real number is higher. */
export interface CodOrderTabCount {
  readonly count: number;
  readonly capped: boolean;
}

/** The count of every tab of the list. */
export type CodOrderTabCounts = Readonly<Record<OrderListTab, CodOrderTabCount>>;

/** The states the API statuses of `excludedStatuses` cover (a partial state goes with its status, ADR 0009 §2). */
export const excludedStatesOf = (statuses: readonly OrderStatus[] = []): CodOrderStatus[] =>
  COD_ORDER_STATUSES.filter((state) => statuses.includes(apiStatusOf(state)));

/** The states one tab counts: its own (every state for `all`) less the excluded ones, as its list shows them. */
export function tabStatesOf(tab: OrderListTab, excluded: readonly CodOrderStatus[]): CodOrderStatus[] {
  const states = ORDER_LIST_TABS.find((entry) => entry.id === tab)?.states ?? COD_ORDER_STATUSES;
  return states.filter((state) => !excluded.includes(state));
}

const sumOver = (rows: readonly CodOrderCounterRow[], states: readonly CodOrderStatus[]): number =>
  rows.reduce((total, row) => (states.includes(row.status) ? total + row.count : total), 0);

/**
 * Each tab's count: the counter rows summed over the tab's states, plus the tab's bounded count (absent: none). A
 * bounded count above `cap` adds `cap` and marks the tab capped.
 */
export function tabCountsOf(
  rows: readonly CodOrderCounterRow[],
  excluded: readonly CodOrderStatus[],
  bounded: Partial<Record<OrderListTab, number>>,
  cap: number,
): CodOrderTabCounts {
  const countOf = (tab: OrderListTab): CodOrderTabCount => {
    const extra = bounded[tab] ?? 0;
    return { count: sumOver(rows, tabStatesOf(tab, excluded)) + Math.min(extra, cap), capped: extra > cap };
  };
  return {
    all: countOf('all'),
    'to-confirm': countOf('to-confirm'),
    callbacks: countOf('callbacks'),
    ready: countOf('ready'),
  };
}
