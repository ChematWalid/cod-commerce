import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { EditorDialog } from '../../../components/editor-dialog';
import type { OrderDetailBuyerDto } from '../../dto';
import { useDetailForm } from '../../hooks/use-detail-form';
import { type ContactForm, contactFormErrors, type DetailFormField } from '../../model/forms';
import { editOrderContact } from '../../writes';
import { FormField } from './form-field';

interface ContactFieldsProps {
  readonly form: ContactForm;
  readonly errors: ReadonlySet<DetailFormField>;
  readonly pending: boolean;
  readonly change: (update: Partial<ContactForm>) => void;
}

function ContactFields({ form, errors, pending, change }: ContactFieldsProps): ReactNode {
  return (
    <>
      <FormField
        labelId="order-ops.detail-contact-name"
        value={form.name}
        disabled={pending}
        refused={errors.has('name') ? 'name' : undefined}
        onValue={(name) => {
          change({ name });
        }}
      />
      <FormField
        labelId="order-ops.detail-contact-phone"
        type="tel"
        dir="ltr"
        inputMode="tel"
        value={form.phone}
        disabled={pending}
        refused={errors.has('phone') ? 'phone' : undefined}
        onValue={(phone) => {
          change({ phone });
        }}
      />
      <FormField
        labelId="order-ops.detail-contact-address"
        value={form.address}
        disabled={pending}
        onValue={(address) => {
          change({ address });
        }}
      />
    </>
  );
}

interface ContactDialogProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly buyer: OrderDetailBuyerDto;
  readonly onClose: () => void;
}

/** Edits the buyer's name, phone and address; the cart, delivery and prices stay as they are. */
export function ContactDialog({ scope, orderId, buyer, onClose }: ContactDialogProps): ReactNode {
  const { form, errors, errorId, pending, change, onSave } = useDetailForm<ContactForm>({
    initial: { name: buyer.name, phone: buyer.phone ?? '', address: buyer.address ?? '' },
    errorsOf: contactFormErrors,
    write: ({ name, phone, address }) =>
      editOrderContact(scope, orderId, {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim() === '' ? null : address.trim(),
      }),
    doneId: 'order-ops.detail-contact-saved',
    onClose,
  });
  return (
    <EditorDialog
      titleId="order-ops.detail-contact-title"
      testId="order-detail-contact-dialog"
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <ContactFields form={form} errors={errors} pending={pending} change={change} />
    </EditorDialog>
  );
}
