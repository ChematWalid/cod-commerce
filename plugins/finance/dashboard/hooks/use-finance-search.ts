import { type ChangeUrl, type UrlState, useUrlState } from '@cod/plugin-merchant-shell/shell-api';
import { type FinanceSearch, parseFinanceSearch, withChange } from '../model/finance-search';

export type ChangeSearch = ChangeUrl<FinanceSearch>;
export type SearchState = UrlState<FinanceSearch>;

export const useFinanceSearch = (): SearchState => useUrlState(parseFinanceSearch, withChange);
