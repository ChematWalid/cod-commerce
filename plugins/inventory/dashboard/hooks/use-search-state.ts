import { type UrlState, useUrlState } from '@cod/plugin-merchant-shell/shell-api';
import { type BuyPricesSearch, parseBuyPricesSearch } from '../model/buy-prices';
import { type MissingSearch, parseMissingSearch } from '../model/missing-search';
import { type MovementsSearch, parseMovementsSearch } from '../model/movements-search';
import { parseStockSearch, type StockSearch } from '../model/stock-search';
import { withChange } from '../model/url-state';

export type SearchState<S> = UrlState<S>;

export const useStockSearch = (): SearchState<StockSearch> => useUrlState(parseStockSearch, withChange<StockSearch>);
export const useMovementsSearch = (): SearchState<MovementsSearch> =>
  useUrlState(parseMovementsSearch, withChange<MovementsSearch>);
export const useMissingSearch = (): SearchState<MissingSearch> =>
  useUrlState(parseMissingSearch, withChange<MissingSearch>);
export const useBuyPricesSearch = (): SearchState<BuyPricesSearch> =>
  useUrlState(parseBuyPricesSearch, withChange<BuyPricesSearch>);
