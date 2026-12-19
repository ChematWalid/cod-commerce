import { useLingui } from '@lingui/react';
import { Label, NativeSelect, NativeSelectOption } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { type DetailFormField, FIELD_ERROR_IDS } from '../../model/forms';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

function Refusal({ id, refused }: { readonly id: string; readonly refused: DetailFormField | undefined }): ReactNode {
  const { i18n } = useLingui();
  if (refused === undefined) return null;
  return (
    <p id={id} role="alert" className="text-destructive text-sm">
      {i18n._(FIELD_ERROR_IDS[refused])}
    </p>
  );
}

interface SelectFieldProps {
  readonly labelId: string;
  /** The first, empty choice ("No reason", "Choose a status"). */
  readonly emptyId: string;
  readonly options: readonly SelectOption[];
  readonly value: string;
  readonly disabled: boolean;
  readonly refused: DetailFormField | undefined;
  readonly onValue: (value: string) => void;
}

/** A dialog's select: a native one (a phone shows its own picker), its error linked to it. */
export function SelectField({
  labelId,
  emptyId,
  options,
  value,
  disabled,
  refused,
  onValue,
}: SelectFieldProps): ReactNode {
  const { i18n } = useLingui();
  const selectId = useId();
  const errorId = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={selectId}>{i18n._(labelId)}</Label>
      <NativeSelect
        id={selectId}
        className="min-h-11 w-full"
        value={value}
        disabled={disabled}
        aria-invalid={refused === undefined ? undefined : true}
        aria-describedby={refused === undefined ? undefined : errorId}
        onChange={(event) => {
          onValue(event.target.value);
        }}
      >
        <NativeSelectOption value="">{i18n._(emptyId)}</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Refusal id={errorId} refused={refused} />
    </div>
  );
}
