import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ReturnsScreen } from '../components/returns-screen';
import { BLOCK_ID, PAGE_ID } from '../constants';
import { useForgetPositionOnSwitch } from '../hooks/use-returns-search';

/** The returns of the caller's active store (the `tracking.returns` leaf): which parcel came back. */
export function ReturnsPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  useForgetPositionOnSwitch(scope?.storeId);
  return (
    <Page pageId={PAGE_ID}>
      <PageTitle>{i18n._('returns.title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCK_ID}>
          <ReturnsScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
