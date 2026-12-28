import { STOCK_REASONS, type StockReason } from '@cod/shared';
import {
  aDay,
  ALL_STORES,
  anId,
  anyText,
  oneOf,
  paramsOf,
  readUrl,
  type StoresChoice,
  type UrlReaders,
} from './url-state';

export const DIRECTIONS = ['in', 'out'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface MovementsSearch {
  readonly reason?: StockReason;
  readonly direction?: Direction;
  readonly from?: string;
  readonly to?: string;
  readonly productId?: string;
  readonly variantId?: string;
  readonly stores?: StoresChoice;
  readonly cursor?: string;
}

const READERS: UrlReaders<MovementsSearch> = {
  reason: oneOf(STOCK_REASONS),
  direction: oneOf(DIRECTIONS),
  from: aDay,
  to: aDay,
  productId: anId,
  variantId: anId,
  stores: oneOf([ALL_STORES]),
  cursor: anyText,
};

export const parseMovementsSearch = (raw: Readonly<Record<string, unknown>>): MovementsSearch => readUrl(READERS, raw);

const filtersOf = ({ reason, direction, from, to, productId, variantId }: MovementsSearch) => ({
  reasons: reason,
  ...{ direction, from, to, productId, variantId },
});

export const movementsParamsOf = (search: MovementsSearch, storeIds: string): Record<string, string> =>
  paramsOf({ ...filtersOf(search), cursor: search.cursor, storeIds });

export const isNarrowed = (search: MovementsSearch): boolean =>
  Object.values(filtersOf(search)).some((value) => value !== undefined);

export const NO_FILTERS: Partial<MovementsSearch> = {
  ...{ reason: undefined, direction: undefined, from: undefined, to: undefined },
  ...{ productId: undefined, variantId: undefined },
};
