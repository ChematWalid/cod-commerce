import { type ShellPageProps, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Page, PageBlock, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ReasonsSection } from '../components/reasons-section';
import { SilenceDaysField } from '../components/silence-days-field';
import { StatusesSection } from '../components/statuses-section';
import { EDIT_SETTINGS_KEY, STATUS_SETTINGS_PAGE_ID, STATUS_SETTINGS_TEST_ID } from '../constants';
import { useOrderSettings } from '../queries';

const STATUSES_BLOCK_ID = 'order-ops-custom-statuses';
const PARCELS_BLOCK_ID = 'order-ops-parcel-ends';
const REASONS_BLOCK_ID = 'order-ops-cancel-reasons';

const BLOCK_TEXT_IDS = {
  statuses: { title: 'order-ops.statuses-title', description: 'order-ops.statuses-description' },
  reasons: { title: 'order-ops.reasons-title', description: 'order-ops.reasons-description' },
  parcels: { title: 'order-ops.parcels-title', description: 'order-ops.parcels-description' },
} as const;

export function StatusSettingsPage({ store }: ShellPageProps): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(store);
  const canEdit = useHeldPermissions(scope).has(EDIT_SETTINGS_KEY);
  const settings = useOrderSettings(scope).data;
  const titled = ({ title, description }: { readonly title: string; readonly description: string }) => ({
    title: i18n._(title),
    description: i18n._(description),
  });
  const sections = { scope, settings, canEdit };
  return (
    <Page pageId={STATUS_SETTINGS_PAGE_ID}>
      <PageTitle>{i18n._('order-ops.page-title')}</PageTitle>
      <PageLayout>
        <PageBlock column="full" blockId={STATUSES_BLOCK_ID} {...titled(BLOCK_TEXT_IDS.statuses)}>
          <div data-testid={STATUS_SETTINGS_TEST_ID} data-store-id={store?.id}>
            <StatusesSection key={store?.id} {...sections} />
          </div>
        </PageBlock>
        <PageBlock column="full" blockId={REASONS_BLOCK_ID} {...titled(BLOCK_TEXT_IDS.reasons)}>
          <ReasonsSection key={store?.id} {...sections} />
        </PageBlock>
        {settings !== undefined && (
          <PageBlock column="full" blockId={PARCELS_BLOCK_ID} {...titled(BLOCK_TEXT_IDS.parcels)}>
            <SilenceDaysField key={store?.id} scope={scope} settings={settings} canEdit={canEdit} />
          </PageBlock>
        )}
      </PageLayout>
    </Page>
  );
}
