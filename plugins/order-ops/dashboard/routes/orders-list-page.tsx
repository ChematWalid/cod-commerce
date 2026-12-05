import { useActiveStore, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { OrderListBody } from '../components/order-list-body';
import { OrdersToolbar } from '../components/orders-toolbar';
import { RowActions } from '../components/row-actions';
import { ORDERS_BLOCK_ID, ORDERS_LIST_TEST_ID, ORDERS_PAGE_ID } from '../constants';
import { useOrderActions } from '../hooks/use-order-actions';
import { useOrderCounts, useOrderList } from '../hooks/use-order-list';
import { useOrderListSearch } from '../hooks/use-order-list-search';
import { usePlaceNames } from '../hooks/use-place-names';
import { useCustomStatuses } from '../queries';

/**
 * The orders of the caller's stores (the `orders.all` leaf): four tabs with counts, search and filters, and a
 * keyset-paged list that is a table on a wide page and cards on a narrow one, with the actions of each row. Its whole
 * state is in the URL (D4214).
 */
export function OrdersListPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const { query, change, clear } = useOrderListSearch();
  const list = useOrderList(scope, query);
  const counts = useOrderCounts(scope, query);
  const statuses = useCustomStatuses(scope);
  const held = useHeldPermissions(scope);
  const orderActions = useOrderActions(scope);
  const places = usePlaceNames([...new Set((list.data?.items ?? []).map((row) => row.wilayaCode))]);
  const all = statuses.data ?? [];
  const settable = all.filter((status) => status.isActive && status.kind === 'order');
  const customStatuses = new Map(all.map(({ id, name, color }) => [id, { name, color }]));
  return (
    <Page pageId={ORDERS_PAGE_ID}>
      <PageTitle>{i18n._('order-ops.orders-title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={ORDERS_BLOCK_ID}>
          <div data-testid={ORDERS_LIST_TEST_ID} className="@container grid gap-4">
            <OrdersToolbar scope={scope} customStatuses={all} query={query} counts={counts.data} onChange={change} />
            <OrderListBody
              list={list}
              query={query}
              context={{ ...places, customStatuses }}
              onChange={change}
              onClear={clear}
              actions={(row) => (
                <RowActions scope={scope} row={row} held={held} statuses={settable} actions={orderActions} />
              )}
            />
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
