import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StudyBody } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useRef, useState } from 'react';
import { failedChangeOf } from '../model/errors';
import { copyOf, createOf, type NewStudy } from '../model/new-study';
import { type StudyWrite, useStudyWrite } from '../queries';

interface ChangeHandlers {
  readonly saved: (id: string) => void;
  readonly gone: () => void;
  readonly deleteSettled: () => void;
}

const newKey = (): string => crypto.randomUUID();

function useUnanswered() {
  const last = useRef<NewStudy | null>(null);
  return {
    create: (body: StudyBody): NewStudy => (last.current = createOf(last.current, body, newKey)),
    copy: (id: string, name: string): NewStudy => (last.current = copyOf(last.current, id, name, newKey)),
    answered: (change: StudyWrite): void => {
      if (last.current === change) last.current = null;
    },
    forget: (): void => {
      last.current = null;
    },
  };
}

function useRunChange(
  scope: StoreScope | null,
  answered: (change: StudyWrite) => void,
  { saved, gone, deleteSettled }: ChangeHandlers,
) {
  const { i18n } = useLingui();
  const [mayHaveSaved, setMayHaveSaved] = useState(false);
  const write = useStudyWrite(scope);
  const run = (change: StudyWrite): void => {
    setMayHaveSaved(false);
    write.mutate(change, {
      onSuccess: (study) => {
        answered(change);
        toast.success(i18n._(change.kind === 'delete' ? 'simulator.deleted' : 'simulator.saved'));
        if (change.kind === 'create' && study) saved(study.id);
      },
      onError: (error) => {
        const failure = failedChangeOf(error);
        if (failure.refused) answered(change);
        setMayHaveSaved(failure.mayHaveSaved);
        if (failure.toastId !== null) toast.error(i18n._(failure.toastId));
        if (failure.closesEditor) gone();
      },
      onSettled: () => {
        if (change.kind === 'delete') deleteSettled();
      },
    });
  };
  return { run, mayHaveSaved, setMayHaveSaved, pending: write.isPending };
}

export function useStudyChanges(scope: StoreScope | null, handlers: ChangeHandlers) {
  const unanswered = useUnanswered();
  const { run, mayHaveSaved, setMayHaveSaved, pending } = useRunChange(scope, unanswered.answered, handlers);
  return {
    mayHaveSaved,
    pending,
    startOver: () => {
      unanswered.forget();
      setMayHaveSaved(false);
    },
    save: (id: string | null, body: StudyBody) => {
      run(id === null ? unanswered.create(body) : { kind: 'update', id, body });
    },
    duplicate: (id: string, name: string) => {
      run(unanswered.copy(id, name));
    },
    remove: (id: string) => {
      run({ kind: 'delete', id });
    },
  };
}
