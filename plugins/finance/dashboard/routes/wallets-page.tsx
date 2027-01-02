import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { FinanceScreen } from '../components/finance-screen';
import { WALLETS_PAGE_ID } from '../constants';

export function WalletsPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={WALLETS_PAGE_ID}>
      <PageTitle>{i18n._('finance.title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={WALLETS_PAGE_ID}>
          <FinanceScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
