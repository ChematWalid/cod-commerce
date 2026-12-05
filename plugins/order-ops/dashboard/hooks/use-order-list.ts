import {
  fetchForStore,
  placeholderWithinStore,
  readRequestToken,
  retriesStoreSwitch,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import { skipToken, useQuery } from '@tanstack/react-query';
import { ordersRequest } from '../api';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';
import type { OrderListPageDto, OrderTabCountDto } from '../dto';
import { listParamsOf } from '../model/order-list-search';

/** The counts ignore every filter but the stores and excluded statuses (D4202), so a filter never refetches them. */
const COUNT_FIELDS = ['storeIds', 'excludedStatuses'] as const;

/**
 * A read of the orders API keyed by the store and the request. The previous answer stays while the next loads, within
 * the same store; a superseded read is aborted; an answer fetched while the store switched is dropped.
 */
function storeRead<T>(prefix: readonly string[], scope: StoreScope | null, path: string, params: Record<string, string>) {
  return {
    queryKey: [...prefix, scope?.storeId ?? null, params],
    queryFn:
      scope === null
        ? skipToken
        : ({ signal }: { readonly signal: AbortSignal }) =>
            fetchForStore(scope.channelToken, readRequestToken, () => ordersRequest<T>(path, params, signal)),
    placeholderData: placeholderWithinStore(prefix.length, scope?.storeId ?? null)<T>,
    retry: retriesStoreSwitch,
  } as const;
}

/** One keyset page of the list for `query`. */
export function useOrderList(scope: StoreScope | null, query: OrderListQuery) {
  return useQuery(storeRead<OrderListPageDto>(ORDER_LIST_QUERY_KEY, scope, '/orders', listParamsOf(query)));
}

/** The count of every tab, within the query's stores. */
export function useOrderCounts(scope: StoreScope | null, query: OrderListQuery) {
  const all = listParamsOf(query);
  const params: Record<string, string> = {};
  for (const field of COUNT_FIELDS) if (all[field] !== undefined) params[field] = all[field];
  return useQuery(
    storeRead<readonly OrderTabCountDto[]>(ORDER_COUNTS_QUERY_KEY, scope, '/orders/counts', params),
  );
}
