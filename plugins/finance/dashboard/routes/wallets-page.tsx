import { BusinessPage } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { FinanceScreen } from '../components/finance-screen';
import { PAGE_ELEMENT_ID, WALLETS_PAGE_ID, WALLETS_PAGE_TEST_ID } from '../constants';

export function WalletsPage(): ReactNode {
  return (
    <BusinessPage
      pageId={WALLETS_PAGE_ID}
      titleId="finance.title"
      elementId={PAGE_ELEMENT_ID}
      testId={WALLETS_PAGE_TEST_ID}
    >
      {(scope) => <FinanceScreen scope={scope} />}
    </BusinessPage>
  );
}
