import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type DispatchAgentView, type DispatchBatchResult, DISPATCH_ROUTES, type OrderParcelView } from '@cod/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { carriersRequest } from './api';
import { CARRIERS_QUERY_KEY, PARCEL_QUERY_KEY } from './constants';
import { pollIntervalOf } from './model/dispatch';

/** The accounts a dispatch can name; readable with `orders.dispatch` alone. */
export function useDispatchAgents(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...CARRIERS_QUERY_KEY, 'agents'], scope, () =>
      carriersRequest<readonly DispatchAgentView[]>(DISPATCH_ROUTES.agents),
    ),
  );
}

/** What the dialog shows of one order. */
export interface DispatchOrderView {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly carrierAccountId: string | null;
  readonly buyer: { readonly name: string };
  readonly items: readonly { readonly name: string | null; readonly sku: string | null; readonly quantity: number }[];
}

const ORDER_QUERY = `query CarriersDispatchOrder($id: String!) { codOrderDetail(id: $id) {
  id orderNumber carrierAccountId buyer { name } items { name sku quantity } } }`;

/**
 * The orders of the dialog, in the order given.
 * shortcut: one read per order (at most 100), a batch read when the dialog gets slow on a full page.
 */
export function useDispatchOrders(scope: StoreScope | null, ids: readonly string[]) {
  return useQueries({
    queries: ids.map((id) =>
      storeQuery(
        [...CARRIERS_QUERY_KEY, 'order'],
        scope,
        async () => (await api.query<{ codOrderDetail: DispatchOrderView }>(ORDER_QUERY, { id })).codOrderDetail,
        { id },
      ),
    ),
  });
}

/** Every batch's results, each read again every second until nothing in it is pending. */
export function useBatchPolls(scope: StoreScope | null, batchIds: readonly string[]) {
  return useQueries({
    queries: batchIds.map((batchId) => ({
      ...storeQuery(
        [...CARRIERS_QUERY_KEY, 'batch'],
        scope,
        () => carriersRequest<DispatchBatchResult>(DISPATCH_ROUTES.batch.replace(':batchId', batchId)),
        { batchId },
      ),
      refetchInterval: (query: { state: { data: DispatchBatchResult | undefined; status: string } }) =>
        pollIntervalOf(query.state.data, query.state.status === 'error'),
    })),
  });
}

/** The order's newest parcel, read again every second while it is on its way to the carrier. */
export function useOrderParcel(scope: StoreScope | null, orderId: string) {
  return useQuery({
    ...storeQuery(
      PARCEL_QUERY_KEY,
      scope,
      () => carriersRequest<OrderParcelView>(DISPATCH_ROUTES.parcel.replace(':id', orderId)),
      { orderId },
    ),
    refetchInterval: (query) => (query.state.data?.parcel?.state === 'dispatching' ? 1000 : false),
  });
}
