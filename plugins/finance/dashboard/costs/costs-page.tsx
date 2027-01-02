import { BusinessPage } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { COSTS_PAGE_ID, COSTS_PAGE_TEST_ID, PAGE_ELEMENT_ID } from '../constants';
import { CostsScreen } from './components/costs-screen';

export function CostsPage(): ReactNode {
  return (
    <BusinessPage
      pageId={COSTS_PAGE_ID}
      titleId="finance.costs-title"
      elementId={PAGE_ELEMENT_ID}
      testId={COSTS_PAGE_TEST_ID}
    >
      {(scope) => <CostsScreen scope={scope} />}
    </BusinessPage>
  );
}
