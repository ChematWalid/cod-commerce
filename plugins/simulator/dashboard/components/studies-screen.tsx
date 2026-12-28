import { ConfirmDeleteDialog, LoadError, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StudyView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { StudyActions } from '../model/actions';
import { isForbidden } from '../model/errors';
import { useStudies, useStudyDefaults } from '../queries';
import { useStudyChanges } from '../hooks/use-study-changes';
import { type EditedStudy, StudyEditor } from './study-editor';
import { SavedStudies } from './saved-studies';

const DELETE_MESSAGE_IDS = {
  title: 'simulator.delete-title',
  body: 'simulator.delete-body',
  cancel: 'simulator.cancel',
  confirm: 'simulator.delete',
};

interface StudiesScreenProps {
  readonly scope: StoreScope | null;
  readonly actions: StudyActions;
}

interface DeleteStudyDialogProps {
  readonly study: StudyView | null;
  readonly changes: ReturnType<typeof useStudyChanges>;
  readonly onClose: () => void;
}

function UnknownOutcomeNotice(): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="alert" className="border-destructive border-s-4 ps-3 text-sm">
      {i18n._('simulator.error-unknown-outcome')}
    </p>
  );
}

interface OpenStudyProps {
  readonly study: EditedStudy;
  readonly canSave: boolean;
  readonly changes: ReturnType<typeof useStudyChanges>;
  readonly onChange: (study: EditedStudy | null) => void;
}

function OpenStudy({ study, canSave, changes, onChange }: OpenStudyProps): ReactNode {
  return (
    <StudyEditor
      study={study}
      canSave={canSave}
      saving={changes.pending}
      onChange={onChange}
      onSave={(body) => {
        changes.save(study.id, body);
      }}
      onBack={() => {
        onChange(null);
      }}
    />
  );
}

function useStudiesScreen(scope: StoreScope | null) {
  const [editing, setEditing] = useState<EditedStudy | null>(null);
  const [deleting, setDeleting] = useState<StudyView | null>(null);
  const changes = useStudyChanges(scope, {
    saved: (id) => {
      setEditing((current) => current && { ...current, id });
    },
    gone: () => {
      setEditing(null);
    },
    deleteSettled: () => {
      setDeleting(null);
    },
  });
  return { editing, setEditing, deleting, setDeleting, changes };
}

function DeleteStudyDialog({ study, changes, onClose }: DeleteStudyDialogProps): ReactNode {
  return (
    <ConfirmDeleteDialog
      item={study}
      nameOf={({ name }) => name}
      messageIds={DELETE_MESSAGE_IDS}
      pending={changes.pending}
      onConfirm={({ id }) => {
        changes.remove(id);
      }}
      onClose={onClose}
    />
  );
}

export function StudiesScreen({ scope, actions }: StudiesScreenProps): ReactNode {
  const { editing, setEditing, deleting, setDeleting, changes } = useStudiesScreen(scope);
  const studies = useStudies(scope);
  const defaults = useStudyDefaults(scope, actions.save);
  if (isForbidden(studies.error)) {
    return <LoadError messageId="simulator.error-forbidden" retryId="simulator.retry" />;
  }
  return (
    <>
      {changes.mayHaveSaved && <UnknownOutcomeNotice />}
      {editing === null ? (
        <SavedStudies
          studies={studies}
          defaults={defaults}
          actions={actions}
          changes={changes}
          onEdit={(study) => {
            changes.dismissNotice();
            setEditing(study);
          }}
          onDelete={setDeleting}
        />
      ) : (
        <OpenStudy study={editing} canSave={actions.save} changes={changes} onChange={setEditing} />
      )}
      <DeleteStudyDialog
        study={deleting}
        changes={changes}
        onClose={() => {
          setDeleting(null);
        }}
      />
    </>
  );
}
