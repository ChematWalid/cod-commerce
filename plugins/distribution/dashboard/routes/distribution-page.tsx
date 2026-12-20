import { useActiveStore, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Page, PageBlock, PageLayout, PageTitle, toast } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ExceptionsBlock } from '../components/exceptions-block';
import { LoadSection } from '../components/load-section';
import { SettingsSection } from '../components/settings-section';
import { Note } from '../components/states';
import { UnsavedBar } from '../components/unsaved-bar';
import { PAGE_ID, SETTINGS_EDIT_KEY } from '../constants';
import { useSaveSettings, useSettings } from '../hooks/use-settings';
import { useSettingsDraft } from '../hooks/use-settings-draft';
import { useSummary } from '../hooks/use-summary';
import { isForbidden, isSettingsInvalid } from '../model/errors';
import { settingsOfForm } from '../model/settings-form';

/** The stored settings can no longer be read: saying so, and that saving replaces them. */
function InvalidNotice({ canEdit }: { readonly canEdit: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <PageBlock column="main" blockId="distribution-invalid">
      <div role="alert" className="text-sm">
        {i18n._(canEdit ? 'distribution.settings-invalid' : 'distribution.settings-invalid-readonly')}
      </div>
    </PageBlock>
  );
}

function RulesSection(props: {
  readonly scope: ReturnType<typeof useStoreScope>;
  readonly canEdit: boolean;
  readonly summary: ReturnType<typeof useSummary>;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <PageBlock
      column="main"
      blockId="distribution-rules"
      title={i18n._('distribution.rules-title')}
      description={i18n._('distribution.rules-description')}
    >
      <ExceptionsBlock
        scope={props.scope}
        canEdit={props.canEdit}
        members={props.summary.data?.members}
        forbidden={isForbidden(props.summary.error)}
      />
    </PageBlock>
  );
}

/** The settings query, its draft and the save, for the page's store. */
function useSettingsPage(scope: ReturnType<typeof useStoreScope>) {
  const { i18n } = useLingui();
  const settings = useSettings(scope);
  const save = useSaveSettings(scope);
  const invalid = isSettingsInvalid(settings.error);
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
        {page.invalid && <InvalidNotice canEdit={canEdit} />}
        <SettingsSection draft={page.draft} disabled={!canEdit || page.saving} failure={page.failure} />
        <RulesSection scope={scope} canEdit={canEdit} summary={summary} />
        <LoadSection summary={summary} />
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
