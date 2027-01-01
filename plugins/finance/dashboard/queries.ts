import {
  fetchForStore,
  readRequestToken,
  retriesStoreSwitch,
  type StoreScope,
  storeQuery,
} from '@cod/plugin-merchant-shell/shell-api';
import {
  type CarrierCashSummaryView,
  FINANCE_ROUTES,
  type FinanceSettingsView,
  type MemberNamesView,
  type MoneyMapView,
  type OutlookView,
  type WalletsView,
} from '@cod/shared';
import { skipToken, useInfiniteQuery, useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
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

interface Paged {
  readonly rows: readonly unknown[];
  readonly nextCursor: string | null;
}

export const usePages = <P extends Paged>(scope: StoreScope | null, path: string, params: Params = {}, asOf = '') =>
  useInfiniteQuery({
    queryKey: [...FINANCE_QUERY_KEY, path, scope?.storeId ?? null, params, asOf],
    queryFn:
      scope === null
        ? skipToken
        : ({ pageParam }: { readonly pageParam: string | null }) =>
            fetchForStore(scope.channelToken, readRequestToken, () =>
              financeRequest<P>(path, { params: { ...params, ...(pageParam === null ? {} : { cursor: pageParam }) } }),
            ),
    initialPageParam: null as string | null,
    getNextPageParam: ({ nextCursor }: P) => nextCursor,
    placeholderData: undefined,
    retry: retriesStoreSwitch,
    ...EVEN_OFFLINE,
  });

export type PagesQuery<P extends Paged> = ReturnType<typeof usePages<P>>;

export const membersOf = (pages: readonly { readonly members: MemberNamesView }[]): MemberNamesView =>
  Object.fromEntries(pages.flatMap(({ members }) => Object.entries(members)));

export const useIsRereading = (): boolean => useIsFetching({ queryKey: FINANCE_QUERY_KEY }) > 0;

export function useRefreshFinance(): () => Promise<void> {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: FINANCE_QUERY_KEY });
}
