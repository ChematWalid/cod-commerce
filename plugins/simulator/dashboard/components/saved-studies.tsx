import { LoadError, LoadingRows, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { StudyView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { useStudyChanges } from '../hooks/use-study-changes';
import type { StudyActions } from '../model/actions';
import { draftOfDefaults, draftOfInputs, fittedName } from '../model/study-form';
import type { useStudies, useStudyDefaults } from '../queries';
import type { EditedStudy } from './study-editor';
import { StudyList } from './study-list';

interface SavedStudiesProps {
  readonly studies: ReturnType<typeof useStudies>;
  readonly defaults: ReturnType<typeof useStudyDefaults>;
  readonly actions: StudyActions;
  readonly changes: ReturnType<typeof useStudyChanges>;
  readonly onEdit: (study: EditedStudy) => void;
  readonly onDelete: (study: StudyView) => void;
}

function NewStudy({ defaults, onEdit }: Pick<SavedStudiesProps, 'defaults' | 'onEdit'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <TapButton
        className="justify-self-start"
        disabled={defaults.data === undefined}
        onClick={() => {
          if (defaults.data) onEdit({ id: null, name: '', draft: draftOfDefaults(defaults.data) });
        }}
      >
        {i18n._('simulator.new')}
      </TapButton>
      {defaults.isError && (
        <LoadError
          messageId="simulator.error-defaults"
          retryId="simulator.retry"
          onRetry={() => void defaults.refetch()}
        />
      )}
    </>
  );
}

export function SavedStudies(props: SavedStudiesProps): ReactNode {
  const { studies, defaults, actions, changes, onEdit, onDelete } = props;
  const { i18n } = useLingui();
  return (
    <>
      {actions.save && <NewStudy defaults={defaults} onEdit={onEdit} />}
      {studies.isError && (
        <LoadError messageId="simulator.error-load" retryId="simulator.retry" onRetry={() => void studies.refetch()} />
      )}
      {studies.isPending && <LoadingRows labelId="simulator.loading" />}
      {studies.data?.length === 0 && <p className="text-muted-foreground py-4 text-sm">{i18n._('simulator.empty')}</p>}
      {studies.data && (
        <StudyList
          studies={studies.data}
          actions={actions}
          busy={changes.pending}
          onOpen={({ id, name, inputs }) => {
            onEdit({ id, name, draft: draftOfInputs(inputs) });
          }}
          onDuplicate={({ id, name }) => {
            changes.duplicate(id, fittedName(i18n._('simulator.copy-name', { name })));
          }}
          onDelete={onDelete}
        />
      )}
    </>
  );
}
