import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useCallback } from 'react';
import { StockScreen } from '../components/stock-screen';
import { STOCK_PAGE_ID } from '../constants';
import { useForgetOnSwitch } from '../hooks/use-forget-on-switch';
import { useStockSearch } from '../hooks/use-search-state';
import { FIRST_PAGE } from '../model/url-state';

export function StockPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const { change } = useStockSearch();
  const forget = useCallback(() => {
    change({ ...FIRST_PAGE, panel: undefined }, { replace: true });
  }, [change]);
  useForgetOnSwitch(scope?.storeId, forget);
  return (
    <Page pageId={STOCK_PAGE_ID}>
      <PageTitle>{i18n._('inventory.title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={STOCK_PAGE_ID}>
          <StockScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
