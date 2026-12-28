import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { CONFIRM_WARNING_DIALOG_TEST_ID } from '../constants';
import type { ConfirmCheck } from '../hooks/use-confirm-check';
import { warningTextOf } from '../model/pre-confirm';
import { ActionDialog } from './action-dialog';

interface ConfirmWarningDialogProps {
  readonly check: ConfirmCheck;
  readonly label: ReactNode;
}

export function ConfirmWarningDialog({ check, label }: ConfirmWarningDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [pending, setPending] = useState(false);
  if (check.warnings.length === 0) return null;
  const submit = (): void => {
    setPending(true);
    void check.confirmAnyway().then((done) => {
      setPending(false);
      if (done) check.close();
    });
  };
  return (
    <ActionDialog
      testId={CONFIRM_WARNING_DIALOG_TEST_ID}
      title={i18n._('order-ops.warn-title')}
      description={label}
      closeLabel={i18n._('order-ops.cancel')}
      submit={{ label: i18n._('order-ops.warn-confirm-anyway'), disabled: false, pending, onSubmit: submit }}
      onClose={check.close}
    >
      {check.warnings.map((warning) => {
        const { what, ifConfirmed } = warningTextOf(warning, (id) => i18n._(id));
        return (
          <div key={warning.checkId} className="grid gap-2 text-sm text-pretty">
            <p>{what}</p>
            <ul className="list-disc ps-5 font-medium">
              {warning.lines.map((line) => (
                <li key={line}>
                  <bdi>{line}</bdi>
                </li>
              ))}
            </ul>
            {ifConfirmed !== null && <p className="text-muted-foreground">{ifConfirmed}</p>}
          </div>
        );
      })}
    </ActionDialog>
  );
}
