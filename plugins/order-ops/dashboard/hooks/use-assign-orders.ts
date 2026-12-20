import { type StoreScope, StoreSwitchedError } from '@cod/plugin-merchant-shell/shell-api';
import { type AssignResult, DISTRIBUTION_ROUTES } from '@cod/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ordersSend } from '../api';
import { ASSIGN_MEMBERS_QUERY_KEY, ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';
import type { AssignBody } from '../model/assign';
import { ORDER_QUERY_KEYS } from '../order-detail/constants';

const REFETCHED = [ORDER_LIST_QUERY_KEY, ORDER_COUNTS_QUERY_KEY, ASSIGN_MEMBERS_QUERY_KEY, ...ORDER_QUERY_KEYS];

/**
 * `POST /orders/assignee` as the active store (the server checks each order's own reach). Once any order changed hands
 * the lists, the order page and the members' loads refetch; a call that failed as a whole leaves the error to the
 * dialog, which words it under the picker.
 */
export function useAssignOrders(scope: StoreScope | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: AssignBody): Promise<AssignResult> => {
      if (scope === null) throw new StoreSwitchedError();
      return ordersSend<AssignResult>(DISTRIBUTION_ROUTES.assignee, 'POST', request, scope.channelToken);
    },
    onSuccess: async (result) => {
      if (!result.results.some((row) => row.outcome === 'assigned')) return;
      await Promise.all(REFETCHED.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}
