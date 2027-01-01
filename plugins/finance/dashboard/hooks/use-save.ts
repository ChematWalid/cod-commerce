import { type StoreScope, useRequestKey, useSaveEnds } from '@cod/plugin-merchant-shell/shell-api';
import type { Words } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { sendWrite } from '../api';
import { PAGE_ELEMENT_ID } from '../constants';
import type { Write } from '../model/write';
import { useRefreshFinance } from '../queries';
import { useWords } from './use-words';

interface SavedAnswer {
  readonly isOverdrawn?: boolean;
}

interface SaveAsked {
  readonly saved: Words;
  readonly onSaved: () => void;
  readonly onRefused?: ((error: Error) => void) | undefined;
}

function keepFocusOnPage(): void {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(PAGE_ELEMENT_ID)?.focus();
  });
}

export function useSave(scope: StoreScope | null, { saved, onSaved, onRefused }: SaveAsked) {
  const { say, sayError } = useWords();
  const keyOf = useRequestKey();
  const refresh = useRefreshFinance();
  const ends = useSaveEnds<SavedAnswer>({ savedText: say(saved), errorTextOf: sayError, onSaved, onRefused });
  const saving = useMutation({
    networkMode: 'always',
    mutationFn: ({ body, ...write }: Write) =>
      sendWrite<SavedAnswer>(scope, { ...write, body: { ...body, idempotencyKey: keyOf({ ...write, body }) } }),
    onSuccess: (answer) => {
      ends.onSuccess(answer);
      if (answer.isOverdrawn === true) toast.warning(say({ id: 'finance.now-below-zero' }));
    },
    onError: ends.onError,
    onSettled: () => void refresh().then(keepFocusOnPage),
  });
  const save = (write: Write): void => {
    if (!saving.isPending) saving.mutate(write);
  };
  const forgetError = (): void => {
    if (saving.isError) saving.reset();
  };
  return { save, isSaving: saving.isPending, error: saving.error, forgetError };
}
