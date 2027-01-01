import { STOCK_SEARCH_MAX, STOCK_STATUSES, type StockStatus } from '@cod/shared';
import {
  ALL_STORES,
  anId,
  oneOf,
  type PagePosition,
  paramsOf,
  readUrl,
  type StoresChoice,
  type UrlReaders,
} from './url-state';

export const STOCK_PANELS = ['add', 'sheet'] as const;
export type StockPanel = (typeof STOCK_PANELS)[number];

export interface StockSearch extends PagePosition {
  readonly q?: string;
  readonly status?: StockStatus;
  readonly stores?: StoresChoice;
  readonly panel?: StockPanel;
}

const READERS: UrlReaders<StockSearch> = {
  q: (text) => text.trim().slice(0, STOCK_SEARCH_MAX),
  status: oneOf(STOCK_STATUSES),
  stores: oneOf([ALL_STORES]),
  after: anId,
  before: anId,
  panel: oneOf(STOCK_PANELS),
};

export const parseStockSearch = (raw: Readonly<Record<string, unknown>>): StockSearch => readUrl(READERS, raw);

export const stockParamsOf = ({ q, status, after, before }: StockSearch, storeIds: string): Record<string, string> =>
  paramsOf({ q, status, after, before, storeIds });

export const isNarrowed = ({ q, status }: StockSearch): boolean => q !== undefined || status !== undefined;

export const NO_FILTERS: Partial<StockSearch> = { q: undefined, status: undefined };
