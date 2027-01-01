import { useQueryClient } from '@tanstack/react-query';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';

export function useOrdersRefresh(): () => void {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [ORDER_LIST_QUERY_KEY, ORDER_COUNTS_QUERY_KEY]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
}
