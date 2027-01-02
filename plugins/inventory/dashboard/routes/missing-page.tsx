import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useCallback } from 'react';
import { MissingScreen } from '../components/missing-screen';
import { MISSING_PAGE_ID } from '../constants';
import { useForgetOnSwitch } from '../hooks/use-forget-on-switch';
import { useMissingSearch } from '../hooks/use-search-state';
import { FIRST_PAGE } from '../model/url-state';

export function MissingPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const { change } = useMissingSearch();
  const forget = useCallback(() => {
    change(FIRST_PAGE, { replace: true });
  }, [change]);
  useForgetOnSwitch(scope?.storeId, forget);
  return (
    <Page pageId={MISSING_PAGE_ID}>
      <PageTitle>{i18n._('inventory.missing')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={MISSING_PAGE_ID}>
          <MissingScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
