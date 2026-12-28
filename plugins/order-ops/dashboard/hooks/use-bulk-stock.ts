import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_LIST_PAGE_MAX } from '@cod/shared';
import { STOCK_WARNINGS_KEY } from '../constants';
import { listFieldOf } from '../model/order-filters';
import { useOrderList } from './use-order-list';

export interface BulkStock {
  readonly isChecking: boolean;
  readonly hasFailed: boolean;
  readonly shortIds: ReadonlySet<string>;
  readonly retry: () => void;
}

export function useBulkStock(scope: StoreScope | null, ids: readonly string[], isAsked: boolean): BulkStock {
  const maySee = useHeldPermissions(scope).has(STOCK_WARNINGS_KEY);
  const list = useOrderList(isAsked && maySee ? scope : null, {
    tab: 'all',
    stock: 'short',
    ids: listFieldOf('ids', ids.join(',')),
    limit: ORDER_LIST_PAGE_MAX,
  });
  return {
    isChecking: list.isFetching,
    hasFailed: list.isError && !list.isFetching,
    shortIds: new Set(list.data?.items.map(({ id }) => id)),
    retry: () => void list.refetch(),
  };
}
