import { useLingui } from '@lingui/react';
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

export interface Choice {
  readonly value: string;
  readonly label: string;
}

interface ChoiceFieldProps {
  readonly label: string;
  readonly value: string;
  readonly choices: readonly Choice[];
  readonly errorId: string | undefined;
  readonly note?: string | undefined;
  /** True while `choices` load: a select whose options change while it is open closes itself (issue 687). */
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}

function ChoiceSelect(props: ChoiceFieldProps & { id: string }): ReactNode {
  const { id, value, choices, errorId, note, disabled = false, onChange } = props;
  const { i18n } = useLingui();
  const described = [note === undefined ? null : `${id}-note`, errorId === undefined ? null : `${id}-error`];
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        id={id}
        className="min-h-11 w-full"
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={described.filter(Boolean).join(' ') || undefined}
      >
        <SelectValue placeholder={i18n._('carriers.choose')}>
          {choices.find((choice) => choice.value === value)?.label}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A labelled select of the form, with its translated error and an optional note under it. */
export function ChoiceField(props: ChoiceFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      <ChoiceSelect {...props} id={id} />
      {props.note !== undefined && (
        <p id={`${id}-note`} className="text-muted-foreground text-xs">
          {props.note}
        </p>
      )}
      {props.errorId !== undefined && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-sm">
          {i18n._(props.errorId)}
        </p>
      )}
    </div>
  );
}
