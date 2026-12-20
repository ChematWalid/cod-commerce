import type { CustomerFilterQuery } from './contracts';
import { CUSTOMER_VIEW_BOUNDS } from './definitions';

/** The customers a list or export reads: the query's filters with its view's bounds merged in, no sort or page. */
export type CustomerFilter = Omit<CustomerFilterQuery, 'view' | 'sort' | 'order'> & { readonly banned?: true };

/** Query keys that say how to answer, not which customers. */
const NOT_FILTERS: ReadonlySet<string> = new Set(['view', 'sort', 'order', 'page', 'limit', 'format']);

const higher = (a: number | undefined, b: number | undefined): number | undefined =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b);
const lower = (a: number | undefined, b: number | undefined): number | undefined =>
  a === undefined ? b : b === undefined ? a : Math.min(a, b);

/** The filter `query` names: a view's bounds tighten, never widen, the caller's own (D4702). */
export function customerFilterOf(query: CustomerFilterQuery): CustomerFilter {
  const bounds = CUSTOMER_VIEW_BOUNDS[query.view];
  const merged: Record<string, unknown> = {
    ...query,
    ordersMin: higher(bounds.ordersMin, query.ordersMin),
    ordersMax: lower(bounds.ordersMax, query.ordersMax),
    returnsMin: higher(bounds.returnsMin, query.returnsMin),
    banned: bounds.banned,
  };
  return Object.fromEntries(
    Object.entries(merged).filter(([key, value]) => value !== undefined && !NOT_FILTERS.has(key)),
  );
}
