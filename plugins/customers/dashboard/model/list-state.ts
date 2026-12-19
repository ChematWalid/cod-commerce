import {
  type CustomerSort,
  CUSTOMER_SEARCH_MAX,
  CUSTOMER_SORTS,
  CUSTOMER_STATUS_GROUP_KEYS,
  type CustomerStatusGroup,
  CUSTOMER_VIEWS,
  CUSTOMERS_PAGE_DEFAULT,
  type CustomerView,
  wholeNumberOf,
} from '@cod/shared';

/** The select value that means "no filter". */
export const ANY = 'any';

/** What the list screen holds: the tab, the filters as typed (text), the sort and the page. */
export interface ListState {
  readonly view: CustomerView;
  readonly storeId: string;
  readonly status: string;
  readonly wilaya: string;
  readonly search: string;
  readonly sort: CustomerSort;
  readonly order: 'asc' | 'desc';
  readonly ordersMin: string;
  readonly ordersMax: string;
  readonly returnsMin: string;
  readonly returnsMax: string;
  readonly spentMin: string;
  readonly spentMax: string;
  readonly lastOrderFrom: string;
  readonly lastOrderTo: string;
  readonly page: number;
}

/** The list as a first visit shows it: every customer, newest order first. */
export const INITIAL_LIST_STATE: ListState = {
  view: 'all',
  storeId: ANY,
  status: ANY,
  wilaya: ANY,
  search: '',
  sort: 'last_order',
  order: 'desc',
  ordersMin: '',
  ordersMax: '',
  returnsMin: '',
  returnsMax: '',
  spentMin: '',
  spentMax: '',
  lastOrderFrom: '',
  lastOrderTo: '',
  page: 1,
};

/** The keys of {@link ListState} that narrow the list (anything but the tab, the sort and the page). */
const FILTER_KEYS = [
  'storeId',
  'status',
  'wilaya',
  'search',
  'ordersMin',
  'ordersMax',
  'returnsMin',
  'returnsMax',
  'spentMin',
  'spentMax',
  'lastOrderFrom',
  'lastOrderTo',
] as const;

/** How many filters are on, for the "Filters (n)" label and the clear button. */
export function activeFilterCount(state: ListState): number {
  return FILTER_KEYS.filter((key) => state[key] !== INITIAL_LIST_STATE[key]).length;
}

const numberParam = (text: string): string | undefined => {
  const value = wholeNumberOf(text);
  return typeof value === 'number' ? String(value) : undefined;
};
const choice = (text: string): string | undefined => (text === ANY ? undefined : text);
const dayStart = (day: string): string | undefined => (day === '' ? undefined : `${day}T00:00:00.000Z`);
const dayEnd = (day: string): string | undefined => (day === '' ? undefined : `${day}T23:59:59.999Z`);

/** The query of the list and of the export: the same filters, the export without the page. */
export function filterParamsOf(state: ListState): Record<string, string | undefined> {
  const search = state.search.trim().slice(0, CUSTOMER_SEARCH_MAX);
  return {
    view: state.view,
    storeId: choice(state.storeId),
    status: choice(state.status),
    wilaya: choice(state.wilaya),
    search: search === '' ? undefined : search,
    ordersMin: numberParam(state.ordersMin),
    ordersMax: numberParam(state.ordersMax),
    returnsMin: numberParam(state.returnsMin),
    returnsMax: numberParam(state.returnsMax),
    spentMin: numberParam(state.spentMin),
    spentMax: numberParam(state.spentMax),
    lastOrderFrom: dayStart(state.lastOrderFrom),
    lastOrderTo: dayEnd(state.lastOrderTo),
    sort: state.sort,
    order: state.order,
  };
}

/** The list's query: the filters and one page. */
export const listParamsOf = (state: ListState): Record<string, string | undefined> => ({
  ...filterParamsOf(state),
  page: String(state.page),
  limit: String(CUSTOMERS_PAGE_DEFAULT),
});

export const isCustomerView = (value: string): value is CustomerView => CUSTOMER_VIEWS.some((view) => view === value);
export const isCustomerSort = (value: string): value is CustomerSort => CUSTOMER_SORTS.some((sort) => sort === value);
export const isStatusGroup = (value: string): value is CustomerStatusGroup =>
  CUSTOMER_STATUS_GROUP_KEYS.some((key) => key === value);

/** The tabs' and sorts' and status groups' catalogue ids (literal, so the catalogue scan sees them). */
export const VIEW_LABEL_IDS: Readonly<Record<CustomerView, string>> = {
  all: 'customers.view-all',
  repeat: 'customers.view-repeat',
  new: 'customers.view-new',
  returned: 'customers.view-returned',
  blocked: 'customers.view-blocked',
};
export const SORT_LABEL_IDS: Readonly<Record<CustomerSort, string>> = {
  last_order: 'customers.sort-last-order',
  orders: 'customers.sort-orders',
  spent: 'customers.sort-spent',
  name: 'customers.sort-name',
};
export const STATUS_GROUP_LABEL_IDS: Readonly<Record<CustomerStatusGroup, string>> = {
  inProgress: 'customers.group-in-progress',
  delivered: 'customers.group-delivered',
  returned: 'customers.group-returned',
  cancelled: 'customers.group-cancelled',
};
