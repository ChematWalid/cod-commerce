import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vendure/dashboard';
import { type ReactNode, useRef } from 'react';
import { TapButton } from './tap-button';

interface ModalProps {
  readonly title: string;
  readonly description: ReactNode;
  readonly closeLabel: string;
  /** Without it the dialog only reports, and closing is its one button. */
  readonly submit?: {
    readonly label: string;
    readonly destructive?: boolean;
    readonly pending?: boolean;
    /** The pending work is a job the server runs by itself, such as a file being made: it may be left. */
    readonly background?: boolean;
    readonly onSubmit: () => void;
  };
  /**
   * For a page a barcode scanner types into: focus starts on the dialog itself, never on a field or a button, and
   * there is no corner button, so a scanner still typing changes no quantity and presses nothing.
   */
  readonly scannerSafe?: boolean;
  readonly testId?: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

const isSaving = (submit: ModalProps['submit']): boolean => submit?.pending === true && submit.background !== true;

function ModalButtons({ closeLabel, submit, onClose }: Pick<ModalProps, 'closeLabel' | 'submit' | 'onClose'>) {
  return (
    <DialogFooter>
      <TapButton variant={submit === undefined ? 'default' : 'outline'} disabled={isSaving(submit)} onClick={onClose}>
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
  );
}

/**
 * A dialog with a title, what it is about, its fields and its buttons. While its write is in flight it cannot be closed:
 * the outcome is told by callbacks that a closed dialog would never hear.
 */
export function Modal(props: ModalProps): ReactNode {
  const { title, description, closeLabel, submit, scannerSafe = false, testId, onClose, children } = props;
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !isSaving(submit)) onClose();
      }}
    >
      <DialogContent
        ref={popup}
        {...(scannerSafe ? { initialFocus: popup, showCloseButton: false } : {})}
        data-testid={testId}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <ModalButtons {...{ closeLabel, submit, onClose }} />
      </DialogContent>
    </Dialog>
  );
}
