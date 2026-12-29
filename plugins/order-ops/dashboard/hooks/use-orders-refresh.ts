import { useQueryClient } from '@tanstack/react-query';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';

/** Reads the list and its counts again, after another plugin's screen changed one of its orders. */
export function useOrdersRefresh(): () => void {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [ORDER_LIST_QUERY_KEY, ORDER_COUNTS_QUERY_KEY]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
}
