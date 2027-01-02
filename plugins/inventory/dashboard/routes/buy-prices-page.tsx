import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useCallback } from 'react';
import { BuyPricesScreen } from '../components/buy-prices-screen';
import { BUY_PRICES_PAGE_ID } from '../constants';
import { useForgetOnSwitch } from '../hooks/use-forget-on-switch';
import { useBuyPricesSearch } from '../hooks/use-search-state';
import { FIRST_PAGE } from '../model/url-state';

export function BuyPricesPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const { change } = useBuyPricesSearch();
  const forget = useCallback(() => {
    change({ ...FIRST_PAGE, store: undefined }, { replace: true });
  }, [change]);
  useForgetOnSwitch(scope?.storeId, forget);
  return (
    <Page pageId={BUY_PRICES_PAGE_ID}>
      <PageTitle>{i18n._('inventory.buy-prices')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={BUY_PRICES_PAGE_ID}>
          <BuyPricesScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
