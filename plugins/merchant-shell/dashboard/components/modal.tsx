import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vendure/dashboard';
import { type ReactNode, useRef } from 'react';
import { TapButton } from './tap-button';

interface ModalProps {
  readonly title: string;
  readonly description: ReactNode;
  readonly closeLabel: string;
  readonly submit?: {
    readonly label: string;
    readonly destructive?: boolean;
    readonly pending?: boolean;
    readonly blocked?: boolean;
    readonly background?: boolean;
    readonly onSubmit: () => void;
  };
  readonly scannerSafe?: boolean;
  readonly testId?: string;
  readonly finalFocus?: () => HTMLElement | true;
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
          disabled={submit.pending === true || submit.blocked === true}
          aria-busy={submit.pending}
          onClick={submit.onSubmit}
        >
          {submit.label}
        </TapButton>
      )}
    </DialogFooter>
  );
}

/** A dialog that stays open while its save runs; `scannerSafe` for pages a scanner types into. */
export function Modal(props: ModalProps): ReactNode {
  const { title, description, closeLabel, submit, scannerSafe = false, testId, finalFocus, onClose, children } = props;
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
        {...(finalFocus === undefined ? {} : { finalFocus })}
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
