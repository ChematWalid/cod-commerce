import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { sendWrite } from '../api';
import { PAGE_ELEMENT_ID } from '../constants';
import type { Words } from '../model/words';
import type { Write } from '../model/write';
import { useRefreshFinance } from '../queries';
import { useIsShown } from './use-is-shown';
import { useRequestKey } from './use-request-key';
import { useWords } from './use-words';

interface SavedAnswer {
  readonly isOverdrawn?: boolean;
}

interface SaveEnds {
  readonly saved: Words;
  readonly onSaved: () => void;
  readonly onRefused?: ((error: Error) => void) | undefined;
}

function keepFocusOnPage(): void {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(PAGE_ELEMENT_ID)?.focus();
  });
}

export function useSave(scope: StoreScope | null, { saved, onSaved, onRefused }: SaveEnds) {
  const { say, sayError } = useWords();
  const isShown = useIsShown();
  const keyOf = useRequestKey();
  const refresh = useRefreshFinance();
  const saving = useMutation({
    networkMode: 'always',
    mutationFn: ({ body, ...write }: Write) =>
      sendWrite<SavedAnswer>(scope, { ...write, body: { ...body, idempotencyKey: keyOf({ ...write, body }) } }),
    onSuccess: ({ isOverdrawn }) => {
      toast.success(say(saved));
      if (isOverdrawn === true) toast.warning(say({ id: 'finance.now-below-zero' }));
      if (isShown.current) onSaved();
    },
    onError: (error) => {
      if (isShown.current) onRefused?.(error);
      else toast.error(sayError(error));
    },
    onSettled: () => void refresh().then(keepFocusOnPage),
  });
  const save = (write: Write): void => {
    if (!saving.isPending) saving.mutate(write);
  };
  return { save, isSaving: saving.isPending, error: saving.error };
}
