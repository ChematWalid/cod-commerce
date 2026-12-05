import { type StoreScope, StoreSwitchedError } from '@cod/plugin-merchant-shell/shell-api';
import type { BulkStatusResult } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { ordersSend } from '../api';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';
import { type BulkStatusRequest, bulkBodyOf, bulkSummaryOf } from '../model/bulk-status';
import { failureMessageIdOf } from './use-settings-write';

/**
 * `POST /orders/bulk` as the active store (each order's own permission and store are checked by the server). A
 * change that went through refetches the list and the counts, since the answer carries no new state; a call that
 * failed as a whole (not one order refused) toasts its reason and leaves the dialog open.
 */
export function useBulkStatus(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: BulkStatusRequest): Promise<readonly BulkStatusResult[]> => {
      if (scope === null) throw new StoreSwitchedError();
      return ordersSend<BulkStatusResult[]>('/orders/bulk', 'POST', bulkBodyOf(request), scope.channelToken);
    },
    onSuccess: async (results) => {
      if (bulkSummaryOf(results).changed === 0) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ORDER_LIST_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ORDER_COUNTS_QUERY_KEY }),
      ]);
    },
    onError: (error: unknown) => {
      toast.error(i18n._(failureMessageIdOf(error)));
    },
  });
}
