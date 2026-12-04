import { useLingui } from '@lingui/react';
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { DIALOG_SAVE_TEST_ID } from '../constants';
import { DialogError } from './form-fields';

interface EditorDialogProps {
  readonly titleId: string;
  readonly testId: string;
  readonly pending: boolean;
  /** The catalogue id of the server's refusal of the last save, if any. */
  readonly errorId: string | null;
  readonly onSave: () => void;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A create/edit dialog: its fields as a form (Enter saves), the refusal, Cancel and Save. */
export function EditorDialog({ titleId, testId, pending, errorId, onSave, onClose, children }: EditorDialogProps) {
  const { i18n } = useLingui();
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{i18n._(titleId)}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          {children}
          <DialogError messageId={errorId} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {i18n._('order-ops.cancel')}
            </Button>
            <Button type="submit" data-testid={DIALOG_SAVE_TEST_ID} disabled={pending} aria-busy={pending}>
              {i18n._('order-ops.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
