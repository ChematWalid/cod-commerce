import {
  orderListQuerySchema,
  PAYOUT_FILTERS,
  type PayoutFilter,
  TRACKING_STATUSES,
  TRACKING_VIEW_STATUSES,
  type TrackingStatus,
  type TrackingView,
} from '@cod/shared';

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
  /** One stage, among those of the open tab. */
  readonly status?: TrackingStatus;
  /** The order filters, named as the orders list and the API name them; one value each. */
  readonly wilayaCodes?: string;
  readonly assignee?: string;
  readonly deliveryType?: string;
  readonly itemCountMin?: string;
  readonly itemCountMax?: string;
  readonly after?: string;
  readonly before?: string;
  /** The order whose parcel drawer is open. */
  readonly orderId?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WILAYA = /^\d{1,2}$/;
/** The filters of the "More filters" panel; the two item bounds count as one. */
const PANEL_FILTERS = [
  ['status'],
  ['wilayaCodes'],
  ['deliveryType'],
  ['assignee'],
  ['itemCountMin', 'itemCountMax'],
] as const;
const FILTER_KEYS = ['q', 'late', 'payout', 'carrier', 'dateFrom', 'dateTo', ...PANEL_FILTERS.flat()] as const;
/** The keys a change of which keeps the page shown. */
const PAGE_KEEPING_KEYS: ReadonlySet<string> = new Set(['orderId', 'after', 'before']);

/** Keeps a value `GET /orders` would accept for that field. */
const asTheApiReads =
  (key: 'assignee' | 'deliveryType' | 'itemCountMin' | 'itemCountMax') =>
  (text: string): string | undefined =>
    orderListQuerySchema.safeParse({ [key]: text }).success ? text : undefined;

/** The stages the status filter offers inside `view`; none where the tab is one stage already. */
export function statusChoicesOf(view: TrackingView = DEFAULT_VIEW): readonly TrackingStatus[] {
  const statuses = TRACKING_VIEW_STATUSES[view] ?? TRACKING_STATUSES;
  return statuses.length > 1 ? statuses : [];
}

/** How each param is read; `undefined` drops it. The router turns `1` and `42` into numbers, so all arrive as text. */
const READERS: Readonly<Record<keyof TrackingSearch, (text: string) => unknown>> = {
  view: (text) => (Object.hasOwn(TRACKING_VIEW_STATUSES, text) ? text : undefined),
  q: (text) => text,
  late: (text) => (text === '1' || text === 'true' ? true : undefined),
  payout: (text) => ((PAYOUT_FILTERS as readonly string[]).includes(text) ? text : undefined),
  carrier: (text) => (/^\d+$/.test(text) ? text : undefined),
  dateFrom: (text) => (DAY.test(text) ? text : undefined),
  dateTo: (text) => (DAY.test(text) ? text : undefined),
  status: (text) => TRACKING_STATUSES.find((status) => status === text),
  wilayaCodes: (text) => (WILAYA.test(text) ? text : undefined),
  assignee: asTheApiReads('assignee'),
  deliveryType: asTheApiReads('deliveryType'),
  itemCountMin: asTheApiReads('itemCountMin'),
  itemCountMax: asTheApiReads('itemCountMax'),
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
  return consistent(defined(Object.fromEntries(read)));
}

/** Drops what the rest of the state rules out: a stage outside the tab, an upper item bound below the lower one. */
function consistent(state: TrackingSearch): TrackingSearch {
  const { status, itemCountMin: min, itemCountMax: max } = state;
  const outside = status !== undefined && !statusChoicesOf(state.view).includes(status);
  const reversed = min !== undefined && max !== undefined && Number(min) > Number(max);
  return defined({
    ...state,
    status: outside ? undefined : status,
    itemCountMax: reversed ? undefined : max,
  });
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
  // A stage belongs to its tab, so another tab starts without one.
  const stage = 'view' in change ? { status: undefined } : {};
  // A new upper bound below the lower one wins, so both boxes keep showing what narrows the list.
  const bound = Number(change.itemCountMax) < Number(state.itemCountMin) ? { itemCountMin: undefined } : {};
  return consistent(defined({ ...state, ...reset, ...stage, ...bound, ...change }));
}

/** The tab alone: search, filters and position cleared. */
export const withoutFilters = (state: TrackingSearch): TrackingSearch => defined({ view: state.view });

/** Whether search or a filter narrows the tab, so an empty result says "no match". */
export const isNarrowed = (state: TrackingSearch): boolean => FILTER_KEYS.some((key) => state[key] !== undefined);

/** How many panel filters are on, for the "More filters" button. */
export const panelFilterCount = (state: TrackingSearch): number =>
  PANEL_FILTERS.filter((keys) => keys.some((key) => state[key] !== undefined)).length;
