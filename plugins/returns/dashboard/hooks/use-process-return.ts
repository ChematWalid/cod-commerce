import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ProcessReturnBody, RETURN_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useRef } from 'react';
import { errorMessageIdOf, isStale, ReturnsApiError } from '../model/errors';
import { routeOf, useReturnsWrite } from '../queries';
import { useIsShown } from './use-is-shown';

/** How processing ended for the return: done, or out of date with the server's code. */
export type Settled = { readonly status: 'done' } | { readonly status: 'failed'; readonly code?: string | undefined };

/**
 * Processes one return, once however often it is pressed. A return the server says is out of date is reported as a toast
 * and settled; any other failure stays with the dialog, which keeps what was typed. A dialog already gone (browser Back)
 * gets every outcome as a toast and settles nothing: the page may have moved on.
 */
export function useProcessReturn(scope: StoreScope | null, id: string, onSettled: (result: Settled) => void) {
  const { i18n } = useLingui();
  const write = useReturnsWrite(scope);
  const isSending = useRef(false);
  const isShown = useIsShown();
  const done = (): void => {
    isSending.current = false;
    toast.success(i18n._('returns.done'));
    if (isShown.current) onSettled({ status: 'done' });
  };
  const failed = (error: unknown): void => {
    isSending.current = false;
    if (isShown.current && !isStale(error)) return;
    toast.error(i18n._(errorMessageIdOf(error)));
    const code = error instanceof ReturnsApiError ? error.code : undefined;
    if (isShown.current) onSettled({ status: 'failed', code });
  };
  const submit = (body: ProcessReturnBody): void => {
    if (isSending.current) return;
    isSending.current = true;
    // `mutateAsync`, not `mutate`: its callbacks are dropped with the component.
    void write.mutateAsync({ path: routeOf(RETURN_ROUTES.process, id), body }).then(done, failed);
  };
  return { submit, pending: write.isPending, error: write.error };
}
