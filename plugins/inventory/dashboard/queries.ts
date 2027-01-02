import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import {
  INVENTORY_ROUTES,
  LOCATION_ROUTES,
  type LocationView,
  type MissingUnitsPage,
  PACKAGING_ROUTES,
  type PackagingView,
  type ProductType,
  type StockCountView,
  type StockHistoryPage,
  type StockListPage,
  type StockSummaryView,
} from '@cod/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryRequest, routeOf, type Write, writeFor } from './api';
import { INVENTORY_QUERY_KEY, PRODUCT_MATCHES_LIMIT, STOCK_COUNT_QUERY_KEY } from './constants';

const EVEN_OFFLINE = { networkMode: 'always' } as const;

type Params = Readonly<Record<string, string>>;

const readOf = <T>(scope: StoreScope | null, path: string, params: Params | null) => ({
  ...storeQuery(
    [...INVENTORY_QUERY_KEY, path],
    params === null ? null : scope,
    () => inventoryRequest<T>(path, { params: params ?? {} }),
    params ?? {},
  ),
  ...EVEN_OFFLINE,
});

export const useStockList = (scope: StoreScope | null, params: Params | null) =>
  useQuery(readOf<StockListPage>(scope, INVENTORY_ROUTES.list, params));

export const useStockSummary = (scope: StoreScope | null, params: Params | null) =>
  useQuery(readOf<StockSummaryView>(scope, INVENTORY_ROUTES.summary, params));

export const useMovements = (scope: StoreScope | null, params: Params | null) =>
  useQuery(readOf<StockHistoryPage>(scope, INVENTORY_ROUTES.history, params));

export const useLocations = (scope: StoreScope | null, isAllowed: boolean) =>
  useQuery(readOf<{ readonly locations: readonly LocationView[] }>(scope, LOCATION_ROUTES.all, isAllowed ? {} : null));

export const usePackages = (scope: StoreScope | null) =>
  useQuery(readOf<{ readonly packages: readonly PackagingView[] }>(scope, PACKAGING_ROUTES.all, {}));

export const useMissingUnits = (scope: StoreScope | null, params: Params | null) =>
  useQuery(readOf<MissingUnitsPage>(scope, INVENTORY_ROUTES.missing, params));

const READ_ONCE = { staleTime: Infinity, gcTime: 0, placeholderData: undefined } as const;

export const useStockCount = (scope: StoreScope | null, itemId: string, params: Params | null) =>
  useQuery({
    ...storeQuery(
      [...STOCK_COUNT_QUERY_KEY, itemId],
      params === null ? null : scope,
      () => inventoryRequest<StockCountView>(routeOf(INVENTORY_ROUTES.count, itemId), { params: params ?? {} }),
      params ?? {},
    ),
    ...EVEN_OFFLINE,
    ...READ_ONCE,
  });

export interface PickedProduct {
  readonly id: string;
  readonly title: string;
  readonly type: ProductType;
  readonly variants: readonly { readonly id: string; readonly name: string; readonly sku: string }[];
}

const PRODUCTS_PATH = '/catalog/products';

export const useProductMatches = (scope: StoreScope | null, text: string) =>
  useQuery(
    readOf<{ readonly items: readonly PickedProduct[] }>(scope, PRODUCTS_PATH, {
      ...(text === '' ? {} : { q: text }),
      take: String(PRODUCT_MATCHES_LIMIT),
    }),
  );

export const useProduct = (scope: StoreScope | null, id: string) =>
  useQuery(readOf<PickedProduct>(scope, `${PRODUCTS_PATH}/${id}`, {}));

export function useRefreshInventory(): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
}

interface WriteEnds {
  readonly onSuccess: () => void;
  readonly onError: (error: Error) => void;
}

export function useInventoryWrite(scope: StoreScope | null, ends: WriteEnds) {
  const refresh = useRefreshInventory();
  return useMutation({
    mutationFn: (write: Write) => writeFor(scope, write),
    ...EVEN_OFFLINE,
    ...ends,
    onSettled: refresh,
  });
}
