import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PackagingScreen } from '../components/packaging-screen';
import { PACKAGING_PAGE_ID } from '../constants';

export function PackagingPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={PACKAGING_PAGE_ID}>
      <PageTitle>{i18n._('inventory.packaging')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={PACKAGING_PAGE_ID}>
          <PackagingScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
