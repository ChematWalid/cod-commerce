/** The two views of the held list: every held submit, or one card per device. */
export const HELD_VIEWS = ['list', 'devices'] as const;

/** One of {@link HELD_VIEWS}. */
export type HeldView = (typeof HELD_VIEWS)[number];

export const isHeldView = (value: string): value is HeldView => (HELD_VIEWS as readonly string[]).includes(value);

/** The store filter's value for every store of the caller. */
export const ALL_STORES = 'all';

/** Longest buyer search the held API takes (`heldFilterSchema`). */
export const HELD_SEARCH_MAX = 100;

/** What the held screen shows: the view, the store, the search and the device "Show orders" narrowed it to. */
export interface HeldListState {
  readonly view: HeldView;
  readonly storeId: string;
  readonly search: string;
  readonly deviceKey: string | undefined;
}

export const INITIAL_HELD_STATE: HeldListState = {
  view: 'list',
  storeId: ALL_STORES,
  search: '',
  deviceKey: undefined,
};

type Params = Readonly<Record<string, string | undefined>>;

const storeOf = (state: HeldListState): string | undefined =>
  state.storeId === ALL_STORES ? undefined : state.storeId;

/**
 * The held filter of the state (`heldFilterSchema`), for the list's query and for "Discard all", so Discard all
 * discards exactly what the list shows: a blank search names no search, and unset fields drop out of the query
 * string and the JSON body alike.
 */
export function heldFilterOf(state: HeldListState): Params {
  const search = state.search.trim();
  return { storeId: storeOf(state), deviceKey: state.deviceKey, search: search === '' ? undefined : search };
}

/** The By-device query of the state: only the store narrows it. */
export const devicesQueryOf = (state: HeldListState): Params => ({ storeId: storeOf(state) });
