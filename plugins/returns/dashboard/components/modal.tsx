import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vendure/dashboard';
import { type ReactNode, useRef } from 'react';
import { TapButton } from './atoms';

interface ModalProps {
  readonly title: string;
  readonly description: ReactNode;
  readonly closeLabel: string;
  /** Without it the dialog only reports, and closing is its one button. */
  readonly submit?: {
    readonly label: string;
    readonly destructive?: boolean;
    readonly pending?: boolean;
    readonly onSubmit: () => void;
  };
  readonly testId?: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

/**
 * A dialog with a title, what it is about, its fields and its buttons. Focus starts on the dialog itself, never on a
 * field or a button: a scanner still typing must change no quantity and press nothing. While its write is in flight it
 * cannot be closed: the outcome is told by callbacks that a closed dialog would never hear.
 */
export function Modal({ title, description, closeLabel, submit, testId, onClose, children }: ModalProps): ReactNode {
  const popup = useRef<HTMLDivElement>(null);
  const isBusy = submit?.pending === true;
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !isBusy) onClose();
      }}
    >
      <DialogContent
        ref={popup}
        initialFocus={popup}
        showCloseButton={false}
        data-testid={testId}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <TapButton variant={submit === undefined ? 'default' : 'outline'} disabled={isBusy} onClick={onClose}>
            {closeLabel}
          </TapButton>
          {submit !== undefined && (
            <TapButton
              variant={submit.destructive === true ? 'destructive' : 'default'}
              disabled={submit.pending}
              aria-busy={submit.pending}
              onClick={submit.onSubmit}
            >
              {submit.label}
            </TapButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
