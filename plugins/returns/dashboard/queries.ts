import {
  placeholderWithinStore,
  readRequestToken,
  sendForStore,
  type StoreScope,
  storeQuery,
} from '@cod/plugin-merchant-shell/shell-api';
import {
  LOCATION_ROUTES,
  type LocationView,
  type Province,
  RETURN_ROUTES,
  type ReturnRow,
  type ReturnsPage,
  type ReturnViewCount,
} from '@cod/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { returnsRequest } from './api';
import { PRODUCT_MATCHES_LIMIT, RETURNS_QUERY_KEY } from './constants';
import { apiParamsOf, type ReturnsSearchState } from './model/returns-search';

/** Offline, a request fails and offers a retry instead of waiting silently for the network. */
const EVEN_OFFLINE = { networkMode: 'always' } as const;

/** `route` with its one parameter filled in. */
export const routeOf = (route: string, id: string): string => route.replace(':id', id);

/** A keyset page of the store; the one shown stays while the next loads. */
export function useReturnsList(scope: StoreScope | null, search: ReturnsSearchState) {
  const params = scope === null ? {} : apiParamsOf(search, scope.storeId);
  const prefix = [...RETURNS_QUERY_KEY, 'list'];
  return useQuery({
    ...storeQuery(prefix, scope, () => returnsRequest<ReturnsPage>(RETURN_ROUTES.list, { params }), params),
    ...EVEN_OFFLINE,
    placeholderData: placeholderWithinStore(prefix.length, scope?.storeId ?? null)<ReturnsPage>,
  });
}

/** Each tab's count within the other filters. */
export function useReturnsCounts(scope: StoreScope | null, search: ReturnsSearchState) {
  // Every tab is counted at once, so the tab and the page shown do not change what is asked.
  const filters: ReturnsSearchState = { ...search, view: 'all', after: undefined, before: undefined };
  const params = scope === null ? {} : apiParamsOf(filters, scope.storeId);
  return useQuery({
    ...storeQuery(
      [...RETURNS_QUERY_KEY, 'counts'],
      scope,
      () => returnsRequest<readonly ReturnViewCount[]>(RETURN_ROUTES.counts, { params }),
      params,
    ),
    ...EVEN_OFFLINE,
  });
}

/** One return, for a dialog opened by its address. */
export function useReturn(scope: StoreScope | null, id: string) {
  return useQuery({
    ...storeQuery(
      [...RETURNS_QUERY_KEY, 'one'],
      scope,
      () => returnsRequest<ReturnRow>(routeOf(RETURN_ROUTES.one, id)),
      { id },
    ),
    ...EVEN_OFFLINE,
    retry: false,
  });
}

/** The stock locations of the store that can take goods, for a member who sees them. */
export function useOpenLocations(scope: StoreScope | null, isSeen: boolean) {
  return useQuery({
    ...storeQuery(
      [...RETURNS_QUERY_KEY, 'locations'],
      scope,
      async () => {
        const { locations } = await returnsRequest<{ locations: readonly LocationView[] }>(LOCATION_ROUTES.all);
        return locations.filter(({ isOpen }) => isOpen);
      },
      {},
    ),
    ...EVEN_OFFLINE,
    enabled: scope !== null && isSeen,
  });
}

const FOREVER = Number.POSITIVE_INFINITY;

/** The public geo reference, which never changes while the page is open. */
export function useProvinces() {
  return useQuery({
    queryKey: ['returns-places'],
    queryFn: () => returnsRequest<readonly Province[]>('/provinces'),
    staleTime: FOREVER,
  });
}

interface ProductOption {
  readonly id: string;
  readonly title: string;
}

/** The store's products matching `text` (`catalog.products.view`); nothing is asked for blank text. */
export function useProductMatches(scope: StoreScope | null, text: string) {
  return useQuery({
    ...storeQuery(
      [...RETURNS_QUERY_KEY, 'products'],
      scope,
      async () => {
        const params = { q: text, take: String(PRODUCT_MATCHES_LIMIT) };
        return (await returnsRequest<{ items: readonly ProductOption[] }>('/catalog/products', { params })).items;
      },
      { text },
    ),
    enabled: scope !== null && text !== '',
  });
}

/** The name of the product a shared link filters by. */
export function useProductTitle(scope: StoreScope | null, id: string) {
  return useQuery(
    storeQuery(
      [...RETURNS_QUERY_KEY, 'product'],
      scope,
      async () => (await returnsRequest<ProductOption>(`/catalog/products/${id}`)).title,
      { id },
    ),
  );
}

/** Reads every returns screen again. */
export function useRefreshReturns(): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: RETURNS_QUERY_KEY });
}

export interface Write {
  readonly path: string;
  readonly method?: 'POST' | 'PUT';
  readonly body?: object;
}

/** One change, sent only while requests still go to the page's store; every returns read is asked again either way. */
export function useReturnsWrite<T = unknown>(scope: StoreScope | null) {
  const refresh = useRefreshReturns();
  return useMutation({
    mutationFn: ({ path, method = 'POST', body }: Write) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () => returnsRequest<T>(path, { method, body })),
    ...EVEN_OFFLINE,
    onSettled: refresh,
  });
}
