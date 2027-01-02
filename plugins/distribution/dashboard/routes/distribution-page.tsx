import { useActiveStore, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Page, PageBlock, PageLayout, PageTitle, toast } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ExceptionsBlock } from '../components/exceptions-block';
import { loadBlock } from '../components/load-block';
import { settingsBlocks } from '../components/settings-blocks';
import { Note } from '../components/states';
import { UnsavedBar } from '../components/unsaved-bar';
import { PAGE_ID, SETTINGS_EDIT_KEY } from '../constants';
import { useSaveSettings, useSettings } from '../hooks/use-settings';
import { useSettingsDraft } from '../hooks/use-settings-draft';
import { useSummary } from '../hooks/use-summary';
import { isForbidden, isSettingsInvalid } from '../model/errors';
import { settingsOfForm } from '../model/settings-form';

type I18n = ReturnType<typeof useLingui>['i18n'];

/** The stored settings can no longer be read: saying so, and that saving replaces them. */
const invalidBlock = (i18n: I18n, canEdit: boolean): ReactNode => (
  <PageBlock key="distribution-invalid" column="main" blockId="distribution-invalid">
    <div role="alert" className="text-sm">
      {i18n._(canEdit ? 'distribution.settings-invalid' : 'distribution.settings-invalid-readonly')}
    </div>
  </PageBlock>
);

const rulesBlock = (
  i18n: I18n,
  scope: ReturnType<typeof useStoreScope>,
  canEdit: boolean,
  summary: ReturnType<typeof useSummary>,
): ReactNode => (
  <PageBlock
    key="distribution-rules"
    column="main"
    blockId="distribution-rules"
    title={i18n._('distribution.rules-title')}
    description={i18n._('distribution.rules-description')}
  >
    <ExceptionsBlock
      scope={scope}
      canEdit={canEdit}
      members={summary.data?.members}
      forbidden={isForbidden(summary.error)}
    />
  </PageBlock>
);

/** The settings query, its draft and the save, for the page's store. */
function useSettingsPage(scope: ReturnType<typeof useStoreScope>) {
  const { i18n } = useLingui();
  const settings = useSettings(scope);
  const invalid = isSettingsInvalid(settings.error);
  const save = useSaveSettings(scope, invalid ? null : (settings.data?.updatedAt ?? null));
  const draft = useSettingsDraft(invalid ? DISTRIBUTION_DEFAULTS : settings.data, invalid);
  const onSave = (): void => {
    const parsed = draft.form === null ? null : settingsOfForm(draft.form);
    if (parsed === null) toast.error(i18n._('distribution.fix-fields'));
    else save.mutate(parsed);
  };
  const failure = settings.isError && !invalid ? { error: settings.error, retry: () => void settings.refetch() } : null;
  return { draft, invalid, failure, saving: save.isPending, onSave };
}

/**
 * Order distribution (the `team.distribution` leaf): how new orders are handed out, when an untouched order is taken
 * back, the working hours that clock counts, the exceptions and the team's load (D4405, D4406, D4408).
 */
export function DistributionPage(): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  const canEdit = useHeldPermissions(scope).has(SETTINGS_EDIT_KEY);
  const summary = useSummary(scope);
  const page = useSettingsPage(scope);
  return (
    <Page pageId={PAGE_ID}>
      <PageTitle>{i18n._('distribution.page-title')}</PageTitle>
      <PageLayout>
        {!canEdit && scope !== null && (
          <PageBlock column="main" blockId="distribution-read-only">
            <Note messageId="distribution.read-only" />
          </PageBlock>
        )}
        {page.invalid && invalidBlock(i18n, canEdit)}
        {settingsBlocks(i18n, { draft: page.draft, disabled: !canEdit || page.saving, failure: page.failure })}
        {rulesBlock(i18n, scope, canEdit, summary)}
        {loadBlock(i18n, summary)}
      </PageLayout>
      {canEdit && (
        <UnsavedBar
          changed={page.draft.changed}
          saving={page.saving}
          onSave={page.onSave}
          onDiscard={page.draft.discard}
        />
      )}
    </Page>
  );
}
