import { useActiveStore, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LocationsScreen } from '../components/locations-screen';
import { LOCATIONS_PAGE_ID } from '../constants';

export function LocationsPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={LOCATIONS_PAGE_ID}>
      <PageTitle>{i18n._('inventory.locations')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={LOCATIONS_PAGE_ID}>
          <LocationsScreen key={scope?.storeId} scope={scope} />
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
