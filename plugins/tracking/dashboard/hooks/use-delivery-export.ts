import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type DeliveryExportTemplateId, type ImportFormat, type OrderExportView, TRACKING_ROUTES } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { trackingRequest } from '../api';
import { POLL_MS, TRACKING_QUERY_KEY } from '../constants';
import { apiParamsOf, type TrackingSearch, without } from '../model/tracking-search';
import { useTrackingWrite } from '../queries';

export interface ExportChoice {
  readonly scope: 'all' | 'page';
  readonly template: DeliveryExportTemplateId;
  readonly format: ImportFormat;
}

const isPending = (view: OrderExportView | undefined): boolean =>
  view !== undefined && (view.status === 'queued' || view.status === 'running');

/** The deliveries export of the page's store; a large one is a job, asked about until it is done or failed. */
export function useDeliveryExport(scope: StoreScope | null) {
  const start = useTrackingWrite<OrderExportView>(scope);
  const id = start.data?.id;
  const polled = useQuery({
    ...storeQuery(
      [...TRACKING_QUERY_KEY, 'export'],
      scope,
      () => trackingRequest<OrderExportView>(`/orders/exports/${id ?? ''}`),
      { id },
    ),
    enabled: id !== undefined && isPending(start.data),
    refetchInterval: ({ state }) => (state.data === undefined || isPending(state.data) ? POLL_MS : false),
  });
  const current = polled.data ?? start.data;
  return {
    current,
    writing: start.isPending || isPending(current),
    error: start.error ?? polled.error,
    run: (search: TrackingSearch, choice: ExportChoice, pageIds: readonly string[]): void => {
      if (scope === null) return;
      const query = without(apiParamsOf(search, scope.storeId), 'after', 'before');
      const body = {
        storeId: scope.storeId,
        ...choice,
        query: choice.scope === 'page' ? { ...query, ids: pageIds.join(',') } : query,
      };
      start.mutate({ path: TRACKING_ROUTES.export, method: 'POST', body });
    },
  };
}
