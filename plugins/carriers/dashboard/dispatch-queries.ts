import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import {
  type DispatchAgentView,
  type DispatchBatchResult,
  type DispatchOrderView,
  DISPATCH_ROUTES,
  type OrderParcelView,
  type ParcelDoubtView,
  TRACKING_ROUTES,
  type TrackingDetail,
} from '@cod/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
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

/** The orders of the dialog the member reaches, in one read; the others are not in the answer. */
export function useDispatchOrders(scope: StoreScope | null, ids: readonly string[]) {
  return useQuery(
    storeQuery(
      [...CARRIERS_QUERY_KEY, 'orders'],
      scope,
      () => carriersRequest<readonly DispatchOrderView[]>(DISPATCH_ROUTES.orders, 'POST', { ids }),
      { ids },
    ),
  );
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
export function useOrderParcel(scope: StoreScope | null, orderId: string, enabled = true) {
  return useQuery({
    ...storeQuery(
      PARCEL_QUERY_KEY,
      scope,
      () => carriersRequest<OrderParcelView>(DISPATCH_ROUTES.parcel.replace(':id', orderId)),
      { orderId },
    ),
    enabled,
    refetchInterval: (query) => (query.state.data?.parcel?.state === 'dispatching' ? 1000 : false),
  });
}

/** Whether the member can take the order's parcel back now; not known without the right to see its tracking. */
export function useCanUndispatch(scope: StoreScope | null, orderId: string) {
  return useQuery(
    storeQuery(
      [...CARRIERS_QUERY_KEY, 'can-undispatch'],
      scope,
      async () => (await carriersRequest<TrackingDetail>(TRACKING_ROUTES.parcel.replace(':id', orderId))).canUndispatch,
      { orderId },
    ),
  );
}

export function useParcelDoubts(scope: StoreScope | null, orderId: string, enabled: boolean) {
  return useQuery({
    ...storeQuery(
      [...CARRIERS_QUERY_KEY, 'parcel-doubts'],
      scope,
      () => carriersRequest<readonly ParcelDoubtView[]>(DISPATCH_ROUTES.doubts.replace(':id', orderId)),
      { orderId },
    ),
    enabled,
  });
}
