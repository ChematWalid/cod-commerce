import { Modal, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import {
  editableFieldsOf,
  editBodyOf,
  type EditErrors,
  editErrorsOf,
  type EditForm,
  editFormOf,
} from '../model/edit-form';
import { Problem } from './atoms';
import type { ItemDialogProps } from './dialog-props';

interface EditFieldsProps {
  readonly held: ReadonlySet<string>;
  readonly form: EditForm;
  readonly errors: EditErrors;
  readonly onChange: (change: Partial<EditForm>) => void;
}

function EditFields({ held, form, errors, onChange }: EditFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const shown = editableFieldsOf(held);
  const number = { inputMode: 'numeric', autoComplete: 'off', dir: 'ltr', className: 'min-h-11' } as const;
  return (
    <div className="grid gap-4">
      {shown.has('price') && (
        <TextField
          {...number}
          label={i18n._('inventory.price')}
          errorId={errors.price}
          value={form.price}
          onChange={(event) => {
            onChange({ price: event.target.value });
          }}
        />
      )}
      {shown.has('lowQuantity') && (
        <TextField
          {...number}
          label={i18n._('inventory.low-quantity')}
          hint={i18n._('inventory.low-quantity-hint')}
          errorId={errors.lowQuantity}
          value={form.lowQuantity}
          onChange={(event) => {
            onChange({ lowQuantity: event.target.value });
          }}
        />
      )}
    </div>
  );
}

export function EditDialog({ scope, held, item, onClose }: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [shown] = useState(item);
  const [form, setForm] = useState(() => editFormOf(shown));
  const [errors, setErrors] = useState<EditErrors>({});
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.edited', onClose);
  const submit = (): void => {
    const found = editErrorsOf(form, shown);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body = editBodyOf(form, shown);
    if (body === null) onClose();
    else save({ path: routeOf(INVENTORY_ROUTES.one, item.id), method: 'PATCH', body });
  };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.edit-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.edit-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <EditFields
        held={held}
        form={form}
        errors={errors}
        onChange={(change) => {
          setForm({ ...form, ...change });
        }}
      />
      <Problem error={error} />
    </Modal>
  );
}
