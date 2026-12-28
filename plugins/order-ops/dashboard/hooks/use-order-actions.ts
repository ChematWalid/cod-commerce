import type { MergeDuplicatesResult } from '@cod/shared';
import { type StoreScope, StoreSwitchedError } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { OrdersApiError, ordersSend } from '../api';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';
import type { OrderActionResultDto, OrderListPageDto, PreConfirmWarningDto } from '../dto';
import { CONFIRM_BLOCKED_CODE } from '../model/api-error';
import type { OrderRowView } from '../model/order-row-view';
import { warningTextOf } from '../model/pre-confirm';
import {
  doneMessageIdOf,
  isMergeResult,
  mergeToastValuesOf,
  type OrderActionJob,
  pageWithResult,
  requestOf,
} from '../model/row-actions';
import { useStoreTokenOf } from './use-store-token-of';
import { failureMessageIdOf } from './use-settings-write';

interface Job {
  readonly row: OrderRowView;
  readonly job: OrderActionJob;
}

/** What a row's buttons call and whether one of them is still working. */
export interface OrderActions {
  /** Runs `job` on the row's order; resolves true when it went through. A refusal is already on screen as a toast. */
  readonly perform: (row: OrderRowView, job: OrderActionJob) => Promise<boolean>;
  /** The order whose action is in flight, so its buttons wait. */
  readonly busyId: string | null;
}

/** The refusal that explains itself: a pre-confirm check's reason is the server's own sentence. */
const failureDetailOf = (error: unknown): string | undefined =>
  error instanceof OrdersApiError && error.code === CONFIRM_BLOCKED_CODE ? error.detail : undefined;

function toastWarnings(warnings: readonly PreConfirmWarningDto[], text: (id: string) => string): void {
  for (const warning of warnings) {
    toast.warning(warningTextOf(warning, text).what, { description: warning.lines.join(', ') });
  }
}

/**
 * Confirm, cancel, schedule, set-status and merge on an order through the P4.S1 and P4.S5b routes, as the order's own
 * store. A success patches the row where it stands (no reload, no jump), refetches the tab counts and toasts, with the
 * pre-confirm warnings the caller has not seen yet; a merge changes two rows, so it refetches the list instead. A refusal toasts its reason.
 */
export function useOrderActions(scope: StoreScope | null): OrderActions {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const tokenOf = useStoreTokenOf(scope);
  const mutation = useMutation({
    mutationFn: async ({ row, job }: Job): Promise<OrderActionResultDto | MergeDuplicatesResult> => {
      const token = tokenOf(row.storeId);
      if (token === null) throw new StoreSwitchedError();
      const { method, path, body } = requestOf(row.id, job);
      return ordersSend<OrderActionResultDto | MergeDuplicatesResult>(path, method, body, token);
    },
    onSuccess: async (result, { job }) => {
      if (isMergeResult(result)) {
        toast.success(i18n._(doneMessageIdOf(job), mergeToastValuesOf(result, i18n.locale)));
        await queryClient.invalidateQueries({ queryKey: ORDER_LIST_QUERY_KEY });
      } else {
        queryClient.setQueriesData<OrderListPageDto>({ queryKey: ORDER_LIST_QUERY_KEY }, (page) =>
          page === undefined ? page : pageWithResult(page, result),
        );
        toast.success(i18n._(doneMessageIdOf(job)));
        if (job.kind !== 'confirm' || !job.hasSeenWarnings) toastWarnings(result.warnings, (id) => i18n._(id));
      }
      await queryClient.invalidateQueries({ queryKey: ORDER_COUNTS_QUERY_KEY });
    },
    onError: (error: unknown) => {
      toast.error(i18n._(failureMessageIdOf(error)), { description: failureDetailOf(error) });
    },
  });
  return {
    perform: (row, job) =>
      mutation.mutateAsync({ row, job }).then(
        () => true,
        () => false,
      ),
    busyId: mutation.isPending ? mutation.variables.row.id : null,
  };
}
