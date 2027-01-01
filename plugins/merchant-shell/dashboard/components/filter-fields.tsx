import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ReactNode, useEffect, useId, useState } from 'react';

/** The select value that stands for "no filter": an option needs a non-empty value. */
const ANY_VALUE = 'any';

/** One option of a {@link ChoiceField}: what the filter is set to, and the words for it. */
export interface Choice<V extends string = string> {
  readonly value: V;
  readonly label: string;
}

interface ChoiceFieldProps<V extends string> {
  readonly label: string;
  /** What "no filter" reads as in the list; without it the field always holds one of the choices. */
  readonly anyLabel?: string;
  readonly value: V | undefined;
  readonly choices: readonly Choice<V>[];
  /** True while `choices` load: a select whose options change while it is open closes itself (issue 687). */
  readonly disabled?: boolean;
  readonly onChange: (value: V | undefined) => void;
}

/** A labelled select of the choices plus "any", which unsets the filter. */
export function ChoiceField<V extends string>({
  label,
  anyLabel,
  value,
  choices,
  disabled = false,
  onChange,
}: ChoiceFieldProps<V>): ReactNode {
  const id = useId();
  const chosen = choices.find((choice) => choice.value === value);
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? (anyLabel === undefined ? undefined : ANY_VALUE)}
        disabled={disabled}
        onValueChange={(next) => {
          onChange(choices.find((choice) => choice.value === next)?.value);
        }}
      >
        <SelectTrigger id={id} className="min-h-11 w-full">
          <SelectValue>{chosen?.label ?? anyLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {anyLabel !== undefined && (
            <SelectItem value={ANY_VALUE} className="min-h-11">
              {anyLabel}
            </SelectItem>
          )}
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value} className="min-h-11">
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface CommitFieldProps {
  readonly label: string;
  readonly value: string | undefined;
  readonly type?: 'text' | 'number';
  readonly maxLength?: number;
  /** An empty box is `undefined`. */
  readonly onCommit: (value: string | undefined) => void;
}

/** A text or number filter that applies when the box loses focus or Enter is pressed, not on every keystroke. */
export function CommitField({ label, value, type = 'text', maxLength, onCommit }: CommitFieldProps): ReactNode {
  const id = useId();
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);
  const commit = (): void => {
    const text = draft.trim();
    if (text !== (value ?? '')) onCommit(text === '' ? undefined : text);
  };
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        min={type === 'number' ? 1 : undefined}
        inputMode={type === 'number' ? 'numeric' : undefined}
        maxLength={maxLength}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
    </div>
  );
}
