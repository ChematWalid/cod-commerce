import { type ShellPageProps, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Page, PageBlock, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ReasonsSection } from '../components/reasons-section';
import { StatusesSection } from '../components/statuses-section';
import { EDIT_SETTINGS_KEY, STATUS_SETTINGS_PAGE_ID, STATUS_SETTINGS_TEST_ID } from '../constants';
import { useOrderSettings } from '../queries';

const STATUSES_BLOCK_ID = 'order-ops-custom-statuses';
const REASONS_BLOCK_ID = 'order-ops-cancel-reasons';

/**
 * Settings → Status customization (`settings.statuses`): the business's custom statuses with "Use label statuses",
 * and its cancel reasons with "Require a reason when cancelling". Everyone who may open the leaf reads; only holders
 * of `store.settings.edit` see the controls enabled, and the server checks every write again (D4113).
 */
export function StatusSettingsPage({ store }: ShellPageProps): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(store);
  const canEdit = useHeldPermissions(scope).has(EDIT_SETTINGS_KEY);
  const settings = useOrderSettings(scope).data;
  const sections = { scope, settings, canEdit };
  return (
    <Page pageId={STATUS_SETTINGS_PAGE_ID}>
      <PageTitle>{i18n._('order-ops.page-title')}</PageTitle>
      <PageLayout>
        <PageBlock
          column="full"
          blockId={STATUSES_BLOCK_ID}
          title={i18n._('order-ops.statuses-title')}
          description={i18n._('order-ops.statuses-description')}
        >
          <div data-testid={STATUS_SETTINGS_TEST_ID} data-store-id={store?.id}>
            <StatusesSection key={store?.id} {...sections} />
          </div>
        </PageBlock>
        <PageBlock
          column="full"
          blockId={REASONS_BLOCK_ID}
          title={i18n._('order-ops.reasons-title')}
          description={i18n._('order-ops.reasons-description')}
        >
          <ReasonsSection key={store?.id} {...sections} />
        </PageBlock>
      </PageLayout>
    </Page>
  );
}
