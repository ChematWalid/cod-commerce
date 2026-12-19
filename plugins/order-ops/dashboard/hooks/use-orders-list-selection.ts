import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import { listParamsOf } from '../model/order-list-search';
import { orderRowViewOf } from '../model/order-row-view';
import type { useOrdersListData } from './use-orders-list-data';
import { useOrderSelection } from './use-order-selection';

/**
 * What is ticked on the page of `data`, as the list shows it. A selection belongs to one store and one URL state (the
 * page cursor included), so any change of either clears it.
 */
export function useOrdersListSelection(
  scope: StoreScope | null,
  query: OrderListQuery,
  data: Pick<ReturnType<typeof useOrdersListData>, 'list' | 'context'>,
) {
  const items = data.list.data?.items ?? [];
  const selection = useOrderSelection(
    `${scope?.storeId ?? ''}|${JSON.stringify(listParamsOf(query))}`,
    items.map((row) => row.id),
  );
  const ticked = items
    .filter((row) => selection.rowSelection.ids.has(row.id))
    .map((row) => orderRowViewOf(row, data.context));
  return { ...selection, ticked };
}
