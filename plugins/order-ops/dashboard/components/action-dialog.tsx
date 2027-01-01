import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';

/** The dialog's own submit: its words, whether it destroys something, and whether it can be pressed now. */
export interface ActionSubmit {
  readonly label: string;
  readonly destructive?: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly onSubmit: () => void;
}

interface ActionDialogProps {
  readonly testId: string;
  readonly title: string;
  readonly description: ReactNode;
  /** The words of the way out: "Cancel" beside a submit, or the only button when there is nothing to submit. */
  readonly closeLabel: string;
  /** Without it the dialog only reports (a result), and its one button is the primary one. */
  readonly submit?: ActionSubmit;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

interface ActionFooterProps {
  readonly closeLabel: string;
  readonly submit: ActionSubmit | undefined;
  readonly onClose: () => void;
}

/** The two buttons: the way out, and the submit (the way out is the only, primary one when there is no submit). */
function ActionFooter({ closeLabel, submit, onClose }: ActionFooterProps): ReactNode {
  return (
    <DialogFooter>
      <Button
        type="button"
        variant={submit === undefined ? 'default' : 'outline'}
        className="min-h-11"
        onClick={onClose}
      >
        {closeLabel}
      </Button>
      {submit !== undefined && (
        <Button
          type="submit"
          className="min-h-11"
          variant={submit.destructive === true ? 'destructive' : 'default'}
          disabled={submit.disabled || submit.pending}
          aria-busy={submit.pending}
        >
          {submit.label}
        </Button>
      )}
    </DialogFooter>
  );
}

/** A modal for one order action: a title, what it is about, its fields as a form (Enter submits) and its buttons. */
export function ActionDialog({
  testId,
  title,
  description,
  closeLabel,
  submit,
  onClose,
  children,
}: ActionDialogProps): ReactNode {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent data-testid={testId} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (submit !== undefined && !submit.disabled) submit.onSubmit();
          }}
        >
          {children}
          <ActionFooter closeLabel={closeLabel} submit={submit} onClose={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
