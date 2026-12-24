import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { MERGE_ORDER_DIALOG_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import { ActionDialog } from './action-dialog';
import { OrderLabel } from './order-label';

interface MergeOrderDialogProps {
  readonly row: OrderRowView;
  /** Resolves true when the orders were merged. */
  readonly onMerge: () => Promise<boolean>;
  readonly onClose: () => void;
}

/**
 * Confirms merging a duplicate into its oldest twin. The row only knows it is flagged, so the text is generic (D4811):
 * the server picks the twin and answers both numbers, which the toast names. A refusal is a toast and the dialog stays.
 */
export function MergeOrderDialog({ row, onMerge, onClose }: MergeOrderDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [pending, setPending] = useState(false);
  const submit = (): void => {
    setPending(true);
    void onMerge().then((done) => {
      setPending(false);
      if (done) onClose();
    });
  };
  return (
    <ActionDialog
      testId={MERGE_ORDER_DIALOG_TEST_ID}
      title={i18n._('order-ops.merge-title')}
      description={<OrderLabel row={row} />}
      closeLabel={i18n._('order-ops.merge-keep')}
      submit={{
        label: i18n._('order-ops.merge-confirm'),
        destructive: true,
        disabled: false,
        pending,
        onSubmit: submit,
      }}
      onClose={onClose}
    >
      <p className="text-sm text-pretty">{i18n._('order-ops.merge-body')}</p>
    </ActionDialog>
  );
}
