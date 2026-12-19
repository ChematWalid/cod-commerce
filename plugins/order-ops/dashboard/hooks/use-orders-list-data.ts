import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import type { CustomStatusDto } from '../dto';
import type { RowContext } from '../model/order-row-view';
import { useCustomStatuses } from '../queries';
import { useOrderCounts, useOrderList } from './use-order-list';
import { usePlaceNames } from './use-place-names';

/** Everything the orders list reads for `query`: the page, the tab counts, the custom statuses and the place names. */
export function useOrdersListData(scope: StoreScope | null, query: OrderListQuery) {
  const list = useOrderList(scope, query);
  const counts = useOrderCounts(scope, query);
  const statuses = useCustomStatuses(scope);
  const places = usePlaceNames([...new Set((list.data?.items ?? []).map((row) => row.wilayaCode))]);
  const customStatusList: readonly CustomStatusDto[] = statuses.data ?? [];
  const context: RowContext = {
    ...places,
    customStatuses: new Map(customStatusList.map(({ id, name, color }) => [id, { name, color }])),
  };
  return {
    list,
    counts: counts.data,
    customStatuses: customStatusList,
    /** The active custom statuses of the order kind: the ones an order can be set to. */
    settableStatuses: customStatusList.filter((status) => status.isActive && status.kind === 'order'),
    context,
  };
}
