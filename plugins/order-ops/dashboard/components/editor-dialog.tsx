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
  /** The confirm button's catalogue id; "Save" unless the dialog does something else ("Cancel order"). */
  readonly saveId?: string;
  /** The dismiss button's catalogue id; "Cancel" unless that word is taken by the action ("Keep order"). */
  readonly closeId?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

type ButtonsProps = Pick<EditorDialogProps, 'pending' | 'onClose'> & {
  readonly saveId: string;
  readonly closeId: string;
};

function DialogButtons({ pending, onClose, saveId, closeId }: ButtonsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        {i18n._(closeId)}
      </Button>
      <Button type="submit" data-testid={DIALOG_SAVE_TEST_ID} disabled={pending} aria-busy={pending}>
        {i18n._(saveId)}
      </Button>
    </DialogFooter>
  );
}

/** A create/edit dialog: its fields as a form (Enter saves), the refusal, Cancel and Save. */
export function EditorDialog(props: EditorDialogProps) {
  const { titleId, testId, errorId, onSave, onClose, children } = props;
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
          <DialogButtons
            pending={props.pending}
            onClose={onClose}
            saveId={props.saveId ?? 'order-ops.save'}
            closeId={props.closeId ?? 'order-ops.cancel'}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
