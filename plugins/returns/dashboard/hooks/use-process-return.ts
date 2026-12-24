import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ProcessReturnBody, RETURN_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useRef } from 'react';
import { errorMessageIdOf, isStale, ReturnsApiError } from '../model/errors';
import { routeOf, useReturnsWrite } from '../queries';

/** How processing ended for the return: done, or out of date with the server's code. */
export type Settled = { readonly status: 'done' } | { readonly status: 'failed'; readonly code?: string | undefined };

/**
 * Processes one return, once however often it is pressed. A return the server says is out of date is reported as a toast
 * and settled; any other failure stays with the dialog, which keeps what was typed.
 */
export function useProcessReturn(scope: StoreScope | null, id: string, onSettled: (result: Settled) => void) {
  const { i18n } = useLingui();
  const write = useReturnsWrite(scope);
  const isSending = useRef(false);
  const submit = (body: ProcessReturnBody): void => {
    if (isSending.current) return;
    isSending.current = true;
    write.mutate(
      { path: routeOf(RETURN_ROUTES.process, id), body },
      {
        onSuccess: () => {
          toast.success(i18n._('returns.done'));
          onSettled({ status: 'done' });
        },
        onError: (error) => {
          if (!isStale(error)) return;
          toast.error(i18n._(errorMessageIdOf(error)));
          onSettled({ status: 'failed', code: error instanceof ReturnsApiError ? error.code : undefined });
        },
        onSettled: () => {
          isSending.current = false;
        },
      },
    );
  };
  return { submit, pending: write.isPending, error: write.error };
}
