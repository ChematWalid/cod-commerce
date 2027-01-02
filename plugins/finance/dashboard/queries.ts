import { type StoreScope, storeQuery, useStorePages } from '@cod/plugin-merchant-shell/shell-api';
import {
  type AdOfProductView,
  type CarrierCashSummaryView,
  FINANCE_ROUTES,
  type FinanceSettingsView,
  type MoneyMapView,
  type OutlookView,
  type WalletsView,
} from '@cod/shared';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { financeRequest } from './api';
import { FINANCE_QUERY_KEY } from './constants';

const EVEN_OFFLINE = { networkMode: 'always' } as const;

type Params = Readonly<Record<string, string>>;

const readOf = <T>(scope: StoreScope | null, path: string, params: Params = {}) => ({
  ...storeQuery([...FINANCE_QUERY_KEY, path], scope, () => financeRequest<T>(path, { params }), params),
  ...EVEN_OFFLINE,
});

export const useMoneyMap = (scope: StoreScope | null) => useQuery(readOf<MoneyMapView>(scope, FINANCE_ROUTES.moneyMap));

export const useOutlook = (scope: StoreScope | null, days: string) =>
  useQuery(readOf<OutlookView>(scope, FINANCE_ROUTES.outlook, { days }));

export const useWallets = (scope: StoreScope | null) => useQuery(readOf<WalletsView>(scope, FINANCE_ROUTES.wallets));

export const useCarrierCash = (scope: StoreScope | null) =>
  useQuery(readOf<CarrierCashSummaryView>(scope, FINANCE_ROUTES.cashSummary));

export const useFinanceSettings = (scope: StoreScope | null) =>
  useQuery(readOf<FinanceSettingsView>(scope, FINANCE_ROUTES.settings));

export const useAdsOfProduct = (scope: StoreScope | null, productId: string) =>
  useQuery(readOf<readonly AdOfProductView[]>(scope, FINANCE_ROUTES.adsOfProduct, { productId }));

export const usePages = <P extends { readonly nextCursor: string | null }>(
  scope: StoreScope | null,
  path: string,
  params: Params = {},
  asOf = '',
) => useStorePages<P>({ scope, queryKey: FINANCE_QUERY_KEY, request: financeRequest, path, params, asOf });

export const useIsRereading = (): boolean => useIsFetching({ queryKey: FINANCE_QUERY_KEY }) > 0;

export function useRefreshFinance(): () => Promise<void> {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: FINANCE_QUERY_KEY });
}
