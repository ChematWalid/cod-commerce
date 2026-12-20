import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

interface NumberFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  /** The message id of what is wrong, shown below the field and linked to it. */
  readonly error?: string | undefined;
  readonly disabled?: boolean;
  readonly testId?: string;
  readonly onChange: (value: string) => void;
}

/** A whole-number input with its label, a help line and an error linked by `aria-describedby`. */
export function NumberField(props: NumberFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [props.hint === undefined ? null : hintId, props.error === undefined ? null : errorId]
    .filter((part) => part !== null)
    .join(' ');
  return (
    <div className="grid w-full gap-1 sm:w-64">
      <Label htmlFor={id}>{props.label}</Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className="text-start"
        data-testid={props.testId}
        disabled={props.disabled === true}
        value={props.value}
        aria-invalid={props.error !== undefined}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        onChange={(event) => {
          props.onChange(event.target.value);
        }}
      />
      {props.hint !== undefined && (
        <p id={hintId} className="text-muted-foreground text-xs">
          {props.hint}
        </p>
      )}
      {props.error !== undefined && (
        <p id={errorId} className="text-destructive text-xs">
          {i18n._(props.error)}
        </p>
      )}
    </div>
  );
}
