import { type StoreScope, StoreSwitchedError, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderExportView, OrderListQuery } from '@cod/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ordersRequest, ordersSend } from '../api';
import { EXPORT_QUERY_KEY } from '../constants';
import {
  type ExportChoice,
  EXPORT_POLL_GIVE_UP_MS,
  EXPORT_POLL_MS,
  exportBodyOf,
  isExportPending,
} from '../model/order-export';

/** Asks for `view` again every few seconds while it is being written, and stops after {@link EXPORT_POLL_GIVE_UP_MS}. */
function useExportProgress(scope: StoreScope | null, view: OrderExportView | undefined) {
  const [gaveUp, setGaveUp] = useState(false);
  const id = view?.id;
  const pending = view !== undefined && isExportPending(view.status);
  useEffect(() => {
    setGaveUp(false);
    if (id === undefined) return undefined;
    const timer = setTimeout(() => {
      setGaveUp(true);
    }, EXPORT_POLL_GIVE_UP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [id]);
  const polled = useQuery({
    ...storeQuery(EXPORT_QUERY_KEY, scope, () => ordersRequest<OrderExportView>(`/orders/exports/${id ?? ''}`), { id }),
    enabled: pending && !gaveUp,
    refetchInterval: ({ state }) => (isExportPending(state.data?.status ?? 'queued') ? EXPORT_POLL_MS : false),
  });
  return { current: polled.data ?? view, gaveUp: gaveUp && pending };
}

/** What starts an export: the list state, the dialog's choice and the ids of the rows the page shows. */
interface ExportStart {
  readonly query: OrderListQuery;
  readonly choice: ExportChoice;
  readonly pageIds: readonly string[];
}

/**
 * An orders export of the active store: `POST /orders/export`, and while the answer says the file is not written yet
 * (a large export is a job), `GET /orders/exports/:id` every {@link EXPORT_POLL_MS} until it is done or failed.
 */
export function useOrderExport(scope: StoreScope | null) {
  const start = useMutation({
    mutationFn: ({ query, choice, pageIds }: ExportStart) => {
      if (scope === null) throw new StoreSwitchedError();
      return ordersSend<OrderExportView>(
        '/orders/export',
        'POST',
        exportBodyOf(scope.storeId, query, choice, pageIds),
        scope.channelToken,
      );
    },
  });
  const progress = useExportProgress(scope, start.data);
  return { start, ...progress };
}
