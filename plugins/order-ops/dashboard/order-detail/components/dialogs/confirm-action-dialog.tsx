import { useLingui } from '@lingui/react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';

/** The words and look of one confirmation: the question, what it does, and the button that does it. */
export interface ConfirmActionTexts {
  readonly titleId: string;
  readonly bodyId: string;
  readonly confirmId: string;
  readonly destructive: boolean;
}

interface ConfirmActionDialogProps {
  readonly texts: ConfirmActionTexts;
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** Asks before an action that is hard to take back or changes how the order is treated (spam flag, trusted device). */
export function ConfirmActionDialog({ texts, pending, onConfirm, onClose }: ConfirmActionDialogProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{i18n._(texts.titleId)}</AlertDialogTitle>
          <AlertDialogDescription>{i18n._(texts.bodyId)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{i18n._('order-ops.cancel')}</AlertDialogCancel>
          <Button
            variant={texts.destructive ? 'destructive' : 'default'}
            className="min-h-11"
            disabled={pending}
            aria-busy={pending}
            onClick={onConfirm}
          >
            {i18n._(texts.confirmId)}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
