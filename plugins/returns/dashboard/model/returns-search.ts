import { RETURN_SORTS, RETURN_VIEWS, type ReturnSort, type ReturnView } from '@cod/shared';

/** The tab the page opens on: the parcels staff still have to process. */
export const DEFAULT_VIEW: ReturnView = 'to-process';
export const DEFAULT_SORT: ReturnSort = 'newest';

/** The returns page's state as its URL holds it, so every view and every open return is a link. */
export interface ReturnsSearchState {
  readonly view?: ReturnView;
  readonly q?: string;
  readonly wilaya?: string;
  readonly productId?: string;
  /** Days the return was opened, `YYYY-MM-DD`. */
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort?: ReturnSort;
  readonly after?: string;
  readonly before?: string;
  /** The return whose dialog is open. */
  readonly returnId?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d+$/;
const FILTER_KEYS = ['q', 'wilaya', 'productId', 'dateFrom', 'dateTo'] as const;
/** The keys a change of which keeps the page shown. */
const PAGE_KEEPING_KEYS: ReadonlySet<string> = new Set(['returnId', 'after', 'before']);

const oneOf = (values: readonly string[], text: string): string | undefined =>
  values.includes(text) ? text : undefined;
const matching = (pattern: RegExp, text: string): string | undefined => (pattern.test(text) ? text : undefined);

/** How each param is read; `undefined` drops it. The router turns `42` into a number, so all arrive as text. */
const READERS: Readonly<Record<keyof ReturnsSearchState, (text: string) => string | undefined>> = {
  view: (text) => oneOf(RETURN_VIEWS, text),
  q: (text) => text,
  wilaya: (text) => matching(ID, text),
  productId: (text) => matching(ID, text),
  dateFrom: (text) => matching(DAY, text),
  dateTo: (text) => matching(DAY, text),
  sort: (text) => oneOf(RETURN_SORTS, text),
  after: (text) => text,
  before: (text) => text,
  returnId: (text) => matching(ID, text),
};

const defined = (state: Readonly<Record<string, unknown>>): Record<string, string> =>
  Object.fromEntries(Object.entries(state).filter(([, value]) => value !== undefined && value !== '')) as Record<
    string,
    string
  >;

/** The state a page URL holds; a param that cannot be read is dropped and the rest kept. */
export function parseReturnsSearch(raw: Readonly<Record<string, unknown>>): ReturnsSearchState {
  const read = Object.entries(READERS).map(([key, reader]): [string, string | undefined] => {
    const value = raw[key];
    const text = typeof value === 'string' || typeof value === 'number';
    return [key, text && value !== '' ? reader(String(value)) : undefined];
  });
  return defined(Object.fromEntries(read));
}

/** The query string of a state; the defaults are left out, so the plain page keeps a plain URL. */
export const searchOf = (state: ReturnsSearchState): Record<string, string> =>
  defined({
    ...state,
    view: state.view === DEFAULT_VIEW ? undefined : state.view,
    sort: state.sort === DEFAULT_SORT ? undefined : state.sort,
  });

/** The state as `GET /orders/returns` reads it, narrowed to one store; the open dialog is not a filter. */
export function apiParamsOf(state: ReturnsSearchState, storeId: string): Record<string, string> {
  const { view = DEFAULT_VIEW, wilaya, dateFrom, dateTo, ...rest } = state;
  return defined({
    ...rest,
    returnId: undefined,
    view,
    wilayaCodes: wilaya,
    openedFrom: dateFrom,
    openedTo: dateTo,
    storeIds: storeId,
  });
}

/** `state` with `change` applied; a new tab or filter returns to the first page. */
export function withChange(state: ReturnsSearchState, change: Partial<ReturnsSearchState>): ReturnsSearchState {
  const keepsPage = Object.keys(change).every((key) => PAGE_KEEPING_KEYS.has(key));
  const reset = keepsPage ? {} : { after: undefined, before: undefined };
  return defined({ ...state, ...reset, ...change });
}

/** The tab and the order of the rows alone: search, filters and position cleared. */
export const withoutFilters = ({ view, sort }: ReturnsSearchState): ReturnsSearchState => defined({ view, sort });

/** What of the URL means something only in the store it was made in: the page, the product and the open return. */
export const NO_STORE_POSITION: Partial<ReturnsSearchState> = {
  after: undefined,
  before: undefined,
  productId: undefined,
  returnId: undefined,
};

/** The search box's text once the URL says `applied`: kept while it already means that, so a typed space stays. */
export const draftAfter = (draft: string, applied: string): string => (draft.trim() === applied ? draft : applied);

/** The cursors, cleared: the list's first page. */
export const FIRST_PAGE: Partial<ReturnsSearchState> = { after: undefined, before: undefined };

interface ListAnswer {
  readonly count: number;
  readonly isFetching: boolean;
  /** These are the rows of the question before, shown while this one is asked. */
  readonly isPlaceholder: boolean;
}

/**
 * What to make of the answer shown. A page with a cursor and no rows, as after its only return was processed, leads back
 * to the first page; nothing is said to be empty while another answer is on its way.
 */
export function pageStep(
  { after, before }: ReturnsSearchState,
  { count, isFetching, isPlaceholder }: ListAnswer,
): 'rows' | 'empty' | 'wait' | 'first-page' {
  if (count > 0) return 'rows';
  if (isPlaceholder) return 'wait';
  if (after === undefined && before === undefined) return 'empty';
  return isFetching ? 'wait' : 'first-page';
}

/** Whether search or a filter narrows the tab, so an empty result says "no match". */
export const isNarrowed = (state: ReturnsSearchState): boolean => FILTER_KEYS.some((key) => state[key] !== undefined);
