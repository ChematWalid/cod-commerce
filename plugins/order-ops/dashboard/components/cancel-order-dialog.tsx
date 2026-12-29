import { CancelParcelQuestionSlot, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { CANCEL_ORDER_DIALOG_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import type { CancelJob } from '../model/row-actions';
import { ActionDialog } from './action-dialog';
import { CancelReasonFields, useCancelForm } from './cancel-reason-fields';
import { NeverSentHint } from './never-sent-hint';
import { OrderLabel } from './order-label';

interface CancelOrderDialogProps {
  readonly scope: StoreScope | null;
  readonly row: OrderRowView;
  /** Resolves true when the order was cancelled. */
  readonly onCancel: (cancel: Omit<CancelJob, 'kind'>) => Promise<boolean>;
  /** Called after an answer about the order's parcel changed the order. */
  readonly onChanged: () => void;
  readonly onClose: () => void;
}

type CancelFormDialogProps = Omit<CancelOrderDialogProps, 'onChanged'> & {
  readonly neverSentParcelIds: readonly string[];
};

/**
 * Cancels an order: the business's live cancel reasons to choose from (needed when the business requires one) and a
 * note, needed when the chosen reason asks for it. The server checks the policy again; its refusal is a toast.
 */
function CancelFormDialog({ scope, row, neverSentParcelIds, onCancel, onClose }: CancelFormDialogProps): ReactNode {
  const { i18n } = useLingui();
  const form = useCancelForm(scope);
  const [pending, setPending] = useState(false);
  const submit = (): void => {
    setPending(true);
    const parcels = neverSentParcelIds.length === 0 ? {} : { neverSentParcelIds };
    void onCancel({ cancelReasonId: form.chosen?.id, note: form.noteToSend, ...parcels }).then((done) => {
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
      <NeverSentHint count={neverSentParcelIds.length} />
      <CancelReasonFields form={form} />
    </ActionDialog>
  );
}

/** The cancel form of a row, after the question whether its parcel was sent while nobody knows (D6143). */
export function CancelOrderDialog({ onChanged, ...props }: CancelOrderDialogProps): ReactNode {
  const { scope, row, onClose } = props;
  return (
    <CancelParcelQuestionSlot {...{ scope, onChanged, onClose }} orderId={row.id} awaitsAnswer={null}>
      {(neverSentParcelIds) => <CancelFormDialog {...props} neverSentParcelIds={neverSentParcelIds} />}
    </CancelParcelQuestionSlot>
  );
}
