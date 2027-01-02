import {
  placeholderWithinStore,
  readRequestToken,
  sendForStore,
  type StoreScope,
  storeQuery,
} from '@cod/plugin-merchant-shell/shell-api';
import {
  type DispatchAgentView,
  DISPATCH_ROUTES,
  type ParcelActionBatch,
  TRACKING_ROUTES,
  type TrackingDetail,
  type TrackingListPage,
  type TrackingViewCount,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, toast } from '@vendure/dashboard';
import { trackingRequest } from './api';
import { POLL_MS, TRACKING_QUERY_KEY } from './constants';
import { contradictionIn, errorMessageIdOf } from './model/errors';
import { apiParamsOf, type TrackingSearch, without } from './model/tracking-search';

/** `route` with its one parameter filled in. */
export const routeOf = (route: string, id: string): string => route.replace(/:\w+$/, id);

/** A keyset page of the store; the one shown stays while the next loads. */
export function useTrackingList(scope: StoreScope | null, search: TrackingSearch) {
  const params = scope === null ? {} : apiParamsOf(search, scope.storeId);
  const prefix = [...TRACKING_QUERY_KEY, 'list'];
  return useQuery({
    ...storeQuery(prefix, scope, () => trackingRequest<TrackingListPage>(TRACKING_ROUTES.list, { params }), params),
    placeholderData: placeholderWithinStore(prefix.length, scope?.storeId ?? null)<TrackingListPage>,
  });
}

/** Each tab's count within the other filters; not the stage, which is picked inside one tab. */
export function useTrackingCounts(scope: StoreScope | null, search: TrackingSearch) {
  const filters =
    scope === null ? {} : without(apiParamsOf(search, scope.storeId), 'view', 'status', 'after', 'before');
  return useQuery(
    storeQuery(
      [...TRACKING_QUERY_KEY, 'counts'],
      scope,
      () => trackingRequest<readonly TrackingViewCount[]>(TRACKING_ROUTES.counts, { params: filters }),
      filters,
    ),
  );
}

export function useParcelDetail(scope: StoreScope | null, id: string) {
  return useQuery(
    storeQuery(
      [...TRACKING_QUERY_KEY, 'detail'],
      scope,
      () => trackingRequest<TrackingDetail>(routeOf(TRACKING_ROUTES.parcel, id)),
      { id },
    ),
  );
}

/** Where a batch stands, asked again until no order is `open`. */
export function useActionBatch(scope: StoreScope | null, batchId: string | null) {
  return useQuery({
    ...storeQuery(
      [...TRACKING_QUERY_KEY, 'batch'],
      scope,
      () => trackingRequest<ParcelActionBatch>(routeOf(TRACKING_ROUTES.actions, batchId ?? '')),
      { batchId },
    ),
    enabled: batchId !== null,
    refetchInterval: ({ state }) =>
      state.status !== 'error' && (state.data?.results.some(({ status }) => status === 'open') ?? true)
        ? POLL_MS
        : false,
  });
}

/** The carrier accounts the carrier filter offers; readable with `orders.dispatch` alone. */
export function useCarrierOptions(scope: StoreScope | null, allowed: boolean) {
  return useQuery({
    ...storeQuery([...TRACKING_QUERY_KEY, 'agents'], scope, () =>
      trackingRequest<readonly DispatchAgentView[]>(DISPATCH_ROUTES.agents),
    ),
    enabled: allowed && scope !== null,
  });
}

interface LabelStatusesAnswer {
  readonly customStatuses: readonly {
    readonly id: string;
    readonly kind: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
  readonly orderSettings: { readonly useLabelStatuses: boolean };
}

const LABEL_STATUSES_QUERY = `query TrackingLabelStatuses {
  customStatuses { id kind name isActive }
  orderSettings { useLabelStatuses }
}`;

/** The business's active label statuses; none while it does not use them. */
export function useLabelStatuses(scope: StoreScope | null) {
  return useQuery({
    ...storeQuery([...TRACKING_QUERY_KEY, 'label-statuses'], scope, () =>
      api.query<LabelStatusesAnswer>(LABEL_STATUSES_QUERY),
    ),
    select: ({ customStatuses, orderSettings }) =>
      orderSettings.useLabelStatuses ? customStatuses.filter((s) => s.kind === 'label' && s.isActive) : [],
  });
}

/** Reads every tracking screen again. */
export function useRefreshTracking(): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: TRACKING_QUERY_KEY });
}

export interface Write {
  readonly path: string;
  readonly method: 'POST' | 'PATCH' | 'PUT';
  readonly body?: object;
}

/**
 * One change sent only while requests still go to the page's store; a refusal is a toast unless a dialog lists it, and every tracking read is
 * asked again either way.
 */
export function useTrackingWrite<T = unknown>(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const refresh = useRefreshTracking();
  return useMutation({
    mutationFn: ({ path, method, body }: Write) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () => trackingRequest<T>(path, { method, body })),
    onError: (error) => {
      if (contradictionIn(error) === null) toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: refresh,
  });
}
