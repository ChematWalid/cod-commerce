import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { OrdersList } from '../components/orders-list';
import { ORDERS_BLOCK_ID, ORDERS_PAGE_ID } from '../constants';

/**
 * The orders of the caller's stores (the `orders.all` leaf): four tabs with counts, search and filters, a keyset-paged
 * list that is a table on a wide page and cards on a narrow one, row actions, bulk actions and export.
 */
export function OrdersListPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={ORDERS_PAGE_ID}>
      <PageTitle>{i18n._('order-ops.orders-title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={ORDERS_BLOCK_ID}>
          <OrdersList scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
