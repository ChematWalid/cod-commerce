import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { wholeNumberOf } from '@cod/shared';
import type { ReactNode } from 'react';
import { EditorDialog } from '../../../components/editor-dialog';
import { useDetailForm } from '../../hooks/use-detail-form';
import { type DiscountForm, discountFormErrors } from '../../model/forms';
import { addOrderDiscount } from '../../writes';
import { FormField } from './form-field';

/** The amount as a whole number (the form already refused anything else) and the trimmed reason. */
const discountInputOf = ({ amount, note }: DiscountForm) => ({ amount: wholeNumberOf(amount) ?? 0, note: note.trim() });

interface DiscountDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly onClose: () => void;
}

/** Adds a manual discount in dinars with the reason for it; the server refuses one that passes the goods' price. */
export function DiscountDialog({ scope, orderId, onClose }: DiscountDialogProps): ReactNode {
  const { form, errors, errorId, pending, change, onSave } = useDetailForm<DiscountForm>({
    initial: { amount: '', note: '' },
    errorsOf: discountFormErrors,
    write: (next) => addOrderDiscount(scope, orderId, discountInputOf(next)),
    doneId: 'order-ops.detail-discount-added',
    onClose,
  });
  const setField = (key: keyof DiscountForm) => (value: string) => {
    change({ [key]: value });
  };
  return (
    <EditorDialog
      titleId="order-ops.detail-discount-title"
      testId="order-detail-discount-dialog"
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <FormField
        labelId="order-ops.detail-discount-amount"
        suffixId="order-ops.detail-discount-unit"
        inputMode="numeric"
        value={form.amount}
        disabled={pending}
        refused={errors.has('amount') ? 'amount' : undefined}
        onValue={setField('amount')}
      />
      <FormField
        labelId="order-ops.detail-discount-note"
        hintId="order-ops.detail-discount-note-hint"
        value={form.note}
        disabled={pending}
        refused={errors.has('note') ? 'note' : undefined}
        onValue={setField('note')}
      />
    </EditorDialog>
  );
}
