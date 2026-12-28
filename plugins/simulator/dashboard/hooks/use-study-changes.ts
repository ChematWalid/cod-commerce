import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StudyBody } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { failedChangeOf } from '../model/errors';
import { type StudyWrite, useStudyWrite } from '../queries';

interface ChangeHandlers {
  readonly saved: (id: string) => void;
  readonly gone: () => void;
  readonly deleteSettled: () => void;
}

export function useStudyChanges(scope: StoreScope | null, { saved, gone, deleteSettled }: ChangeHandlers) {
  const { i18n } = useLingui();
  const [mayHaveSaved, setMayHaveSaved] = useState(false);
  const write = useStudyWrite(scope);
  const run = (change: StudyWrite): void => {
    setMayHaveSaved(false);
    write.mutate(change, {
      onSuccess: (study) => {
        toast.success(i18n._(change.kind === 'delete' ? 'simulator.deleted' : 'simulator.saved'));
        if (change.kind === 'save' && study) saved(study.id);
      },
      onError: (error) => {
        const failure = failedChangeOf(error);
        setMayHaveSaved(failure.mayHaveSaved);
        if (failure.toastId !== null) toast.error(i18n._(failure.toastId));
        if (failure.closesEditor) gone();
      },
      onSettled: () => {
        if (change.kind === 'delete') deleteSettled();
      },
    });
  };
  return {
    mayHaveSaved,
    pending: write.isPending,
    dismissNotice: () => {
      setMayHaveSaved(false);
    },
    save: (id: string | null, body: StudyBody) => {
      run({ kind: 'save', id, body });
    },
    duplicate: (id: string, name: string) => {
      run({ kind: 'duplicate', id, name });
    },
    remove: (id: string) => {
      run({ kind: 'delete', id });
    },
  };
}
