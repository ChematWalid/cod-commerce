import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { TrackingScreen } from '../components/tracking-screen';
import { BLOCK_ID, PAGE_ID } from '../constants';

/** The parcels of the caller's active store (the `tracking.shipments` leaf): which parcel needs someone. */
export function TrackingPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={PAGE_ID}>
      <PageTitle>{i18n._('tracking.title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCK_ID}>
          <TrackingScreen scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
