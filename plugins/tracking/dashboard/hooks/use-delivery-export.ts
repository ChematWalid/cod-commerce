import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type DeliveryExportTemplateId, type ImportFormat, type OrderExportView, TRACKING_ROUTES } from '@cod/shared';
import { apiParamsOf, type TrackingSearch, without } from '../model/tracking-search';
import { usePolledJob } from './use-polled-job';

export interface ExportChoice {
  readonly scope: 'all' | 'page';
  readonly template: DeliveryExportTemplateId;
  readonly format: ImportFormat;
}

/** The deliveries export of the page's store; a large one is a job, asked about until it is done or failed. */
export function useDeliveryExport(scope: StoreScope | null) {
  const { start, ...job } = usePolledJob<OrderExportView>(scope, 'export', (id) => `/orders/exports/${id}`);
  return {
    ...job,
    run: (search: TrackingSearch, choice: ExportChoice, pageIds: readonly string[]): void => {
      if (scope === null) return;
      const query = without(apiParamsOf(search, scope.storeId), 'after', 'before');
      const body = {
        storeId: scope.storeId,
        ...choice,
        query: choice.scope === 'page' ? { ...query, ids: pageIds.join(',') } : query,
      };
      start({ path: TRACKING_ROUTES.export, method: 'POST', body });
    },
  };
}
