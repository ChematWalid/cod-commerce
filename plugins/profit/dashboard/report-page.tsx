import { BusinessPage } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { ReportScreen } from './components/report-screen';
import { REPORT_ELEMENT_ID, REPORT_PAGE_ID, REPORT_PAGE_TEST_ID } from './constants';

export function ReportPage(): ReactNode {
  return (
    <BusinessPage
      pageId={REPORT_PAGE_ID}
      titleId="profit.title"
      elementId={REPORT_ELEMENT_ID}
      testId={REPORT_PAGE_TEST_ID}
    >
      {(scope) => <ReportScreen scope={scope} />}
    </BusinessPage>
  );
}
