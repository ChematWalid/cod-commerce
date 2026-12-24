import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { DialogActions } from '../components/return-dialog';
import { CREATE_KEY, PROCESS_KEY } from '../constants';

/** What the dialog may offer this member, and what the page does once a return changed. */
export function useDialogActions(scope: StoreScope | null, close: () => void): DialogActions {
  const held = useHeldPermissions(scope);
  return {
    scope,
    canProcess: held.has(PROCESS_KEY),
    canCancel: held.has(CREATE_KEY),
    onSettled: close,
    onCancelled: close,
    onClose: close,
  };
}
