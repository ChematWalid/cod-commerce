import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { RETURN_ERROR_CODES, type ReturnRow } from '@cod/shared';
import { useState } from 'react';
import type { DialogActions } from '../components/return-dialog';
import { CREATE_KEY, PROCESS_KEY } from '../constants';

/** What the dialog may offer this member, and what the page does once a return changed. */
export function useDialogActions(scope: StoreScope | null, close: () => void): DialogActions {
  const held = useHeldPermissions(scope);
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  return {
    scope,
    canProcess: held.has(PROCESS_KEY),
    canCancel: held.has(CREATE_KEY),
    // shortcut: a row does not say whether the server would cancel it, so an undelivered one offers it only after the
    // server refused to process it because the buyer has the goods; drop this once the row carries the answer.
    isCancellable: (row: ReturnRow) => row.kind === 'after-delivery' || refused.has(row.id),
    onSettled: (row, result) => {
      if (result.status === 'failed' && result.code === RETURN_ERROR_CODES.NOT_RETURNED) {
        setRefused(new Set([...refused, row.id]));
      }
      close();
    },
    onCancelled: close,
    onClose: close,
  };
}
