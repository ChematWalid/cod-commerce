import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useCallback } from 'react';
import { MovementsScreen } from '../components/movements-screen';
import { MOVEMENTS_PAGE_ID } from '../constants';
import { useForgetOnSwitch } from '../hooks/use-forget-on-switch';
import { useMovementsSearch } from '../hooks/use-search-state';
import { FIRST_PAGE } from '../model/url-state';

export function MovementsPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const { change } = useMovementsSearch();
  const forget = useCallback(() => {
    change({ ...FIRST_PAGE, productId: undefined, variantId: undefined, locationId: undefined }, { replace: true });
  }, [change]);
  useForgetOnSwitch(scope?.storeId, forget);
  return (
    <Page pageId={MOVEMENTS_PAGE_ID}>
      <PageTitle>{i18n._('inventory.movements')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={MOVEMENTS_PAGE_ID}>
          <MovementsScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
