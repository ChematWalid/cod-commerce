import { type StoreScope, useActiveStore, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { ORDERS_LIST_TEST_ID, VIEW_ALL_KEY } from '../constants';
import { useOrderActions } from '../hooks/use-order-actions';
import { useOrderListSearch } from '../hooks/use-order-list-search';
import { useOrdersListData } from '../hooks/use-orders-list-data';
import { useOrdersListSelection } from '../hooks/use-orders-list-selection';
import { BulkLayer } from './bulk-layer';
import { ExportButton } from './export-button';
import { OrderListBody } from './order-list-body';
import { OrdersToolbar } from './orders-toolbar';
import { RowActions } from './row-actions';
import { selectSlotOf } from './selection-cells';

/**
 * The orders list of the active store: toolbar, rows with their actions and checkboxes, and the bulk bar. Its whole
 * state is in the URL (D4214); what is ticked is local and belongs to the page shown.
 */
export function OrdersList({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const store = useActiveStore();
  const { query, change, clear } = useOrderListSearch();
  const data = useOrdersListData(scope, query);
  const held = useHeldPermissions(scope);
  const orderActions = useOrderActions(scope);
  const selection = useOrdersListSelection(scope, query, data);
  return (
    <div data-testid={ORDERS_LIST_TEST_ID} className="@container grid gap-4">
      <OrdersToolbar
        scope={scope}
        customStatuses={data.customStatuses}
        query={query}
        counts={data.counts}
        onChange={change}
        trailing={<ExportButton scope={scope} storeName={store?.name} query={query} allowed={held.has(VIEW_ALL_KEY)} />}
      />
      <OrderListBody
        list={data.list}
        query={query}
        context={data.context}
        onChange={change}
        onClear={clear}
        select={selectSlotOf(selection.rowSelection)}
        actions={(row) => (
          <RowActions scope={scope} row={row} held={held} statuses={data.settableStatuses} actions={orderActions} />
        )}
      />
      <BulkLayer
        scope={scope}
        rows={selection.ticked}
        statuses={data.settableStatuses}
        onKeepOnly={selection.keepOnly}
        onClear={selection.clear}
      />
    </div>
  );
}
