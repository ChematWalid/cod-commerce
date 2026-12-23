import { PAYOUT_FILTERS, type PayoutFilter, TRACKING_VIEW_STATUSES, type TrackingView } from '@cod/shared';

/** The tab the page opens on: the parcels still on their way, the ones that may need someone. */
export const DEFAULT_VIEW: TrackingView = 'active';

/** The tracking page's state as its URL holds it, so every view and every open parcel is a link. */
export interface TrackingSearch {
  readonly view?: TrackingView;
  readonly q?: string;
  readonly late?: true;
  readonly payout?: PayoutFilter;
  /** A carrier account id. */
  readonly carrier?: string;
  /** Days of dispatch, `YYYY-MM-DD`. */
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly after?: string;
  readonly before?: string;
  /** The order whose parcel drawer is open. */
  readonly orderId?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const FILTER_KEYS = ['q', 'late', 'payout', 'carrier', 'dateFrom', 'dateTo'] as const;
/** The keys a change of which keeps the page shown. */
const PAGE_KEEPING_KEYS: ReadonlySet<string> = new Set(['orderId', 'after', 'before']);

/** How each param is read; `undefined` drops it. The router turns `1` and `42` into numbers, so all arrive as text. */
const READERS: Readonly<Record<keyof TrackingSearch, (text: string) => unknown>> = {
  view: (text) => (Object.hasOwn(TRACKING_VIEW_STATUSES, text) ? text : undefined),
  q: (text) => text,
  late: (text) => (text === '1' || text === 'true' ? true : undefined),
  payout: (text) => ((PAYOUT_FILTERS as readonly string[]).includes(text) ? text : undefined),
  carrier: (text) => (/^\d+$/.test(text) ? text : undefined),
  dateFrom: (text) => (DAY.test(text) ? text : undefined),
  dateTo: (text) => (DAY.test(text) ? text : undefined),
  after: (text) => text,
  before: (text) => text,
  orderId: (text) => (/^\d+$/.test(text) ? text : undefined),
};

const defined = (state: Readonly<Record<string, unknown>>): TrackingSearch =>
  Object.fromEntries(Object.entries(state).filter(([, value]) => value !== undefined));

/** The state a page URL holds; a param that cannot be read is dropped and the rest kept. */
export function parseTrackingSearch(raw: Readonly<Record<string, unknown>>): TrackingSearch {
  const read = Object.entries(READERS).map(([key, reader]): [string, unknown] => {
    const value = raw[key];
    const text = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
    return [key, text && value !== '' ? reader(String(value)) : undefined];
  });
  return defined(Object.fromEntries(read));
}

/** `params` without the named keys. */
export const without = (params: Readonly<Record<string, string>>, ...keys: readonly string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(params).filter(([key]) => !keys.includes(key)));

const textOf = (state: Readonly<Record<string, unknown>>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(state)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, value === true ? '1' : String(value)]),
  );

/** The query string of a state; the default view is left out, so the plain page keeps a plain URL. */
export const searchOf = (state: TrackingSearch): Record<string, string> =>
  textOf({ ...state, view: state.view === DEFAULT_VIEW ? undefined : state.view });

/** The state as `GET /orders/tracking` reads it, narrowed to one store; the open drawer is not a filter. */
export function apiParamsOf(state: TrackingSearch, storeId: string): Record<string, string> {
  const { dateFrom, dateTo, view = DEFAULT_VIEW } = state;
  const params = textOf({ ...state, view, dispatchedFrom: dateFrom, dispatchedTo: dateTo, storeIds: storeId });
  return without(params, 'orderId', 'dateFrom', 'dateTo');
}

/** `state` with `change` applied; a new tab or filter returns to the first page. */
export function withChange(state: TrackingSearch, change: Partial<TrackingSearch>): TrackingSearch {
  const keepsPage = Object.keys(change).every((key) => PAGE_KEEPING_KEYS.has(key));
  const reset = keepsPage ? {} : { after: undefined, before: undefined };
  return defined({ ...state, ...reset, ...change });
}

/** The tab alone: search, filters and position cleared. */
export const withoutFilters = (state: TrackingSearch): TrackingSearch => defined({ view: state.view });

/** Whether search or a filter narrows the tab, so an empty result says "no match". */
export const isNarrowed = (state: TrackingSearch): boolean => FILTER_KEYS.some((key) => state[key] !== undefined);
