import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { ErrorText } from './error-text';

interface TextAreaFieldProps {
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
  readonly isRequired?: boolean;
  readonly errorId?: string | undefined;
  readonly onChange: (value: string) => void;
}

/** One labelled text of several lines with its translated error. */
export function TextAreaField(props: TextAreaFieldProps): ReactNode {
  const { label, value, maxLength, isRequired = false, errorId, onChange } = props;
  const { i18n } = useLingui();
  const id = useId();
  const messageId = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        maxLength={maxLength}
        value={value}
        aria-required={isRequired}
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={errorId === undefined ? undefined : messageId}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {errorId !== undefined && <ErrorText id={messageId}>{i18n._(errorId)}</ErrorText>}
    </div>
  );
}
