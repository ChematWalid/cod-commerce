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

/**
 * The list state as the API reads it, narrowed to the active store: the list, its counts and its export are that
 * store's (D4209), whatever stores the URL names.
 */
function activeStoreParamsOf(scope: StoreScope | null, query: OrderListQuery): Record<string, string> {
  const params = listParamsOf(query);
  return scope === null ? params : { ...params, storeIds: scope.storeId };
}

/**
 * A read of the orders API keyed by the store and the request. The previous answer stays while the next loads, within
 * the same store; a superseded read is aborted; an answer fetched while the store switched is dropped.
 */
function storeRead<T>(
  prefix: readonly string[],
  scope: StoreScope | null,
  path: string,
  params: Record<string, string>,
) {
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
  return useQuery(
    storeRead<OrderListPageDto>(ORDER_LIST_QUERY_KEY, scope, '/orders', activeStoreParamsOf(scope, query)),
  );
}

/**
 * The count of every tab in the active store. The counts ignore every filter but the stores and excluded statuses
 * (D4202), so a filter never refetches them.
 */
export function useOrderCounts(scope: StoreScope | null, query: OrderListQuery) {
  const { storeIds, excludedStatuses } = activeStoreParamsOf(scope, query);
  const params = {
    ...(storeIds !== undefined && { storeIds }),
    ...(excludedStatuses !== undefined && { excludedStatuses }),
  };
  return useQuery(storeRead<readonly OrderTabCountDto[]>(ORDER_COUNTS_QUERY_KEY, scope, '/orders/counts', params));
}
