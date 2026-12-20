import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ComponentProps, ReactNode } from 'react';
import { type DetailFormField, FIELD_ERROR_IDS } from '../../model/forms';

type InputProps = Omit<
  ComponentProps<typeof TextField>,
  'label' | 'hint' | 'suffix' | 'errorId' | 'value' | 'onChange'
>;

interface FormFieldProps extends InputProps {
  readonly labelId: string;
  readonly hintId?: string;
  readonly suffixId?: string;
  readonly value: string;
  /** The refused field, when this one is it; its message shows under the input. */
  readonly refused?: DetailFormField | undefined;
  readonly onValue: (value: string) => void;
}

/** A dialog's text field: its label, hint and suffix by catalogue id, and the message of its refusal. */
export function FormField({ labelId, hintId, suffixId, refused, onValue, ...input }: FormFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      {...input}
      label={i18n._(labelId)}
      hint={hintId === undefined ? undefined : i18n._(hintId)}
      suffix={suffixId === undefined ? undefined : i18n._(suffixId)}
      errorId={refused === undefined ? undefined : FIELD_ERROR_IDS[refused]}
      onChange={(event) => {
        onValue(event.target.value);
      }}
    />
  );
}
