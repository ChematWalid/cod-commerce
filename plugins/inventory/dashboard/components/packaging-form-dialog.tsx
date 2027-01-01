import { Modal, type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, PACKAGING_ROUTES, type PackagingView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useRequestKey } from '../hooks/use-request-key';
import {
  EMPTY_PACKAGING_FORM,
  firstCountIsBought,
  newPackagingOf,
  packagingChangeOf,
  type PackagingForm,
  packagingFormOf,
  type PackagingProblems,
  packagingProblemsOf,
  type PackagingRights,
} from '../model/packaging';
import { Problem } from './atoms';
import { PackagingProducts } from './packaging-products';
import { WalletSwitch } from './wallet-switch';

interface PackagingFormDialogProps {
  readonly scope: StoreScope | null;
  readonly rights: PackagingRights;
  readonly packaging: PackagingView | null;
  readonly onClose: () => void;
}

interface FieldsProps {
  readonly form: PackagingForm;
  readonly problems: PackagingProblems;
  readonly onChange: (change: Partial<PackagingForm>) => void;
}

const NUMBER = { inputMode: 'numeric', autoComplete: 'off', dir: 'ltr' } as const;

interface FormFieldProps extends FieldsProps {
  readonly field: keyof PackagingProblems;
  readonly labelId: string;
  readonly hintId?: string;
}

function FormField({ form, problems, onChange, field, labelId, hintId }: FormFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      {...(field === 'name' ? {} : NUMBER)}
      className="min-h-11"
      label={i18n._(labelId)}
      hint={hintId === undefined ? undefined : i18n._(hintId)}
      errorId={problems[field]}
      value={form[field]}
      onChange={(event) => {
        onChange({ [field]: event.target.value });
      }}
    />
  );
}

function FirstCount(props: FieldsProps): ReactNode {
  const { form, onChange } = props;
  return (
    <>
      <FormField {...props} field="quantity" labelId="inventory.packaging-first-count" />
      {firstCountIsBought(form) && (
        <WalletSwitch
          isOn={form.isFromWallet}
          onChange={(isFromWallet) => {
            onChange({ isFromWallet });
          }}
        />
      )}
    </>
  );
}

function useSubmit({ scope, packaging, onClose }: PackagingFormDialogProps) {
  const [shown] = useState(packaging);
  const [form, setForm] = useState(() => (shown === null ? EMPTY_PACKAGING_FORM : packagingFormOf(shown)));
  const [problems, setProblems] = useState<PackagingProblems>({});
  const savedId = shown === null ? 'inventory.packaging-added' : 'inventory.packaging-saved';
  const { save, isSaving, error } = useItemWrite(scope, savedId, onClose);
  const keyOf = useRequestKey();
  const submit = (): void => {
    const found = packagingProblemsOf(form);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    if (shown === null) {
      const body = newPackagingOf(form);
      if (body !== null) save({ path: PACKAGING_ROUTES.all, body, idempotencyKey: keyOf(body) });
      return;
    }
    const change = packagingChangeOf(shown, form);
    if (change === null) onClose();
    else save({ path: routeOf(PACKAGING_ROUTES.one, shown.id), method: 'PATCH', body: change });
  };
  const onChange = (change: Partial<PackagingForm>): void => {
    setForm({ ...form, ...change });
  };
  return { fields: { form, problems, onChange }, submit, isSaving, error };
}

export function PackagingFormDialog(props: PackagingFormDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, rights, packaging, onClose } = props;
  const { fields, submit, isSaving, error } = useSubmit(props);
  const title =
    packaging === null
      ? i18n._('inventory.packaging-add')
      : i18n._('inventory.edit-title', { name: isolateName(packaging.name) });
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={title}
      description={i18n._('inventory.packaging-form-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <FormField {...fields} field="name" labelId="inventory.packaging-name" />
        {rights.canPrice && <FormField {...fields} field="price" labelId="inventory.packaging-price-field" />}
        <FormField
          {...fields}
          field="lowQuantity"
          labelId="inventory.low-quantity"
          hintId="inventory.packaging-low-hint"
        />
        {packaging === null && rights.canAdjust && <FirstCount {...fields} />}
        <PackagingProducts
          scope={scope}
          canPick={rights.canPickProducts}
          products={fields.form.products}
          onChange={(products) => {
            fields.onChange({ products });
          }}
        />
        <Problem error={error} />
      </div>
    </Modal>
  );
}
