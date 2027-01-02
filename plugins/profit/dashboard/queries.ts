import { type StoreScope, storeQuery, useStorePages } from '@cod/plugin-merchant-shell/shell-api';
import {
  type AdProfitsView,
  type Pnl,
  type ProductProfitsView,
  PROFIT_ROUTES,
  type ProfitChangesView,
  type ProfitHealthView,
  type WilayaProfitsView,
} from '@cod/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { profitRequest } from './api';
import { PROFIT_QUERY_KEY } from './constants';
import type { ReportParams } from './model/report-search';

const readOf = <T>(scope: StoreScope | null, path: string, params: ReportParams) => ({
  ...storeQuery([...PROFIT_QUERY_KEY, path], scope, () => profitRequest<T>(path, { params }), params),
  placeholderData: undefined,
  networkMode: 'always' as const,
});

export const useReport = (scope: StoreScope | null, params: ReportParams) =>
  useQuery(readOf<Pnl>(scope, PROFIT_ROUTES.report, params));

export const useProfitHealth = (scope: StoreScope | null, params: ReportParams) =>
  useQuery(readOf<ProfitHealthView>(scope, PROFIT_ROUTES.health, params));

export const useProfitChanges = (scope: StoreScope | null, params: ReportParams) =>
  useStorePages<ProfitChangesView>({
    ...{ scope, queryKey: PROFIT_QUERY_KEY, request: profitRequest, path: PROFIT_ROUTES.changes, params },
  });

export const useProductProfits = (scope: StoreScope | null, params: ReportParams) =>
  useStorePages<ProductProfitsView>({
    ...{ scope, queryKey: PROFIT_QUERY_KEY, request: profitRequest, path: PROFIT_ROUTES.products, params },
  });

export const useWilayaProfits = (scope: StoreScope | null, product: string, params: ReportParams) =>
  useQuery(readOf<WilayaProfitsView>(scope, PROFIT_ROUTES.wilayas.replace(':id', product), params));

export const useAdProfits = (scope: StoreScope | null, product: string, params: ReportParams) =>
  useQuery(readOf<AdProfitsView>(scope, PROFIT_ROUTES.ads.replace(':id', product), params));

export function useRefreshProfit(): () => Promise<void> {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: PROFIT_QUERY_KEY });
}
