import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ADD_FIELDS, type AddField, type AddFields } from '../model/add-form';

const FIELD_LABEL_IDS: Readonly<Record<AddField, string>> = {
  quantity: 'inventory.quantity',
  price: 'inventory.price',
  lowQuantity: 'inventory.low-quantity',
};

interface AddFieldsRowProps {
  readonly legend: ReactNode;
  readonly shown: ReadonlySet<AddField>;
  readonly fields: AddFields;
  readonly errors: Partial<Record<AddField, string>>;
  readonly onChange: (fields: AddFields) => void;
  readonly children?: ReactNode;
}

export function AddFieldsRow({ legend, shown, fields, errors, onChange, children }: AddFieldsRowProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <fieldset className="bg-card grid gap-3 rounded-lg border p-3">
      <legend className="px-1 font-medium">{legend}</legend>
      <div className="grid grid-cols-1 items-start gap-3 @xl:grid-cols-3">
        {ADD_FIELDS.filter((field) => shown.has(field)).map((field) => (
          <TextField
            key={field}
            label={i18n._(FIELD_LABEL_IDS[field])}
            errorId={errors[field]}
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            className="min-h-11"
            value={fields[field]}
            onChange={(event) => {
              onChange({ ...fields, [field]: event.target.value });
            }}
          />
        ))}
      </div>
      {children}
    </fieldset>
  );
}
