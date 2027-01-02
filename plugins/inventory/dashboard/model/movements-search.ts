import {
  STOCK_REASONS,
  type StockReason,
  urlDay,
  urlOneOf,
  urlParamsOf,
  readUrlState,
  type UrlReaders,
} from '@cod/shared';
import { ALL_STORES, anId, anyText, type PagePosition, type StoresChoice } from './url-state';

export const DIRECTIONS = ['in', 'out'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface MovementsSearch extends PagePosition {
  readonly reason?: StockReason;
  readonly direction?: Direction;
  readonly from?: string;
  readonly to?: string;
  readonly productId?: string;
  readonly variantId?: string;
  readonly locationId?: string;
  readonly stores?: StoresChoice;
}

const READERS: UrlReaders<MovementsSearch> = {
  reason: urlOneOf(STOCK_REASONS),
  direction: urlOneOf(DIRECTIONS),
  from: urlDay,
  to: urlDay,
  productId: anId,
  variantId: anId,
  locationId: anId,
  stores: urlOneOf([ALL_STORES]),
  after: anyText,
  before: anyText,
};

export const parseMovementsSearch = (raw: Readonly<Record<string, unknown>>): MovementsSearch =>
  readUrlState(READERS, raw);

const filtersOf = ({ reason, direction, from, to, productId, variantId, locationId }: MovementsSearch) => ({
  reasons: reason,
  ...{ direction, from, to, productId, variantId, locationId },
});

export const movementsParamsOf = (search: MovementsSearch, storeIds: string): Record<string, string> =>
  urlParamsOf({ ...filtersOf(search), after: search.after, before: search.before, storeIds });

export const isNarrowed = (search: MovementsSearch): boolean =>
  Object.values(filtersOf(search)).some((value) => value !== undefined);

export const NO_FILTERS: Partial<MovementsSearch> = {
  ...{ reason: undefined, direction: undefined, from: undefined, to: undefined },
  ...{ productId: undefined, variantId: undefined, locationId: undefined },
};
