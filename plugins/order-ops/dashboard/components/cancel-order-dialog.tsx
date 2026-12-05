import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { CANCEL_ORDER_DIALOG_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import { ActionDialog } from './action-dialog';
import { CancelReasonFields, useCancelForm } from './cancel-reason-fields';
import { OrderLabel } from './order-label';

interface CancelOrderDialogProps {
  readonly scope: StoreScope | null;
  readonly row: OrderRowView;
  /** Resolves true when the order was cancelled. */
  readonly onCancel: (cancelReasonId: string | undefined, note: string | undefined) => Promise<boolean>;
  readonly onClose: () => void;
}

/**
 * Cancels an order: the business's live cancel reasons to choose from (needed when the business requires one) and a
 * note, needed when the chosen reason asks for it. The server checks the policy again; its refusal is a toast.
 */
export function CancelOrderDialog({ scope, row, onCancel, onClose }: CancelOrderDialogProps): ReactNode {
  const { i18n } = useLingui();
  const form = useCancelForm(scope);
  const [pending, setPending] = useState(false);
  const submit = (): void => {
    setPending(true);
    void onCancel(form.chosen?.id, form.noteToSend).then((done) => {
      setPending(false);
      if (done) onClose();
    });
  };
  return (
    <ActionDialog
      testId={CANCEL_ORDER_DIALOG_TEST_ID}
      title={i18n._('order-ops.cancel-order-title')}
      description={<OrderLabel row={row} />}
      closeLabel={i18n._('order-ops.cancel-order-keep')}
      submit={{
        label: i18n._('order-ops.cancel-order-confirm'),
        destructive: true,
        disabled: form.missing,
        pending,
        onSubmit: submit,
      }}
      onClose={onClose}
    >
      <CancelReasonFields form={form} />
    </ActionDialog>
  );
}
