import { useActiveStore, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { StudiesScreen } from '../components/studies-screen';
import { BLOCK_ID, PAGE_ID, PAGE_TEST_ID } from '../constants';
import { actionsFor } from '../model/actions';

export function StudyPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const actions = actionsFor(useHeldPermissions(scope));
  return (
    <Page pageId={PAGE_ID}>
      <PageTitle>{i18n._('simulator.title')}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCK_ID}>
          <div data-testid={PAGE_TEST_ID} className="grid grid-cols-1 gap-4">
            <StudiesScreen scope={scope} actions={actions} />
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
