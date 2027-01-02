import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { currencySign, wholeNumberOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { EditorDialog } from '../../../components/editor-dialog';
import { useDetailForm } from '../../hooks/use-detail-form';
import { useSeenTotal } from '../../hooks/use-seen-total';
import { type DetailFormField, type DiscountForm, discountFormErrors } from '../../model/forms';
import { addOrderDiscount } from '../../writes';
import { FormField } from './form-field';
import { TotalChanged } from './total-changed';

/** The amount as a whole number (the form already refused anything else) and the trimmed reason. */
const discountInputOf = ({ amount, note }: DiscountForm) => ({ amount: wholeNumberOf(amount) ?? 0, note: note.trim() });

interface DiscountFieldsProps {
  readonly form: DiscountForm;
  readonly errors: ReadonlySet<DetailFormField>;
  readonly pending: boolean;
  readonly change: (update: Partial<DiscountForm>) => void;
}

function DiscountFields({ form, errors, pending, change }: DiscountFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const setField = (key: keyof DiscountForm) => (value: string) => {
    change({ [key]: value });
  };
  return (
    <>
      <FormField
        labelId="order-ops.detail-discount-amount"
        suffix={currencySign(i18n.locale)}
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
    </>
  );
}

interface DiscountDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  /** The order total on screen, sent as `expectedTotal` so a retry never takes the amount off twice. */
  readonly total: number;
  readonly onClose: () => void;
}

/** Adds a manual discount in dinars with the reason for it; the server refuses one that passes the goods' price. */
export function DiscountDialog({ scope, orderId, total, onClose }: DiscountDialogProps): ReactNode {
  const seen = useSeenTotal(total);
  const { form, errors, errorId, pending, change, onSave } = useDetailForm<DiscountForm>({
    initial: { amount: '', note: '' },
    errorsOf: discountFormErrors,
    write: (next) => addOrderDiscount(scope, orderId, { ...discountInputOf(next), expectedTotal: seen.expectedTotal }),
    doneId: 'order-ops.detail-discount-added',
    onClose,
    onRefused: seen.onRefused,
  });
  return (
    <EditorDialog
      titleId="order-ops.detail-discount-title"
      testId="order-detail-discount-dialog"
      pending={pending}
      errorId={seen.stale === null ? errorId : null}
      onSave={onSave}
      onClose={onClose}
    >
      <DiscountFields form={form} errors={errors} pending={pending} change={change} />
      <TotalChanged total={seen.stale} />
    </EditorDialog>
  );
}
