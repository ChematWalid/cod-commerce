import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ComponentProps, type ReactNode, useId } from 'react';

export interface Choice {
  readonly value: string;
  readonly label: string;
}

/** A value an option can hold that stands for "no filter". */
export const ANY_VALUE = 'any';

interface SelectFieldProps {
  readonly label: string;
  readonly value: string;
  readonly choices: readonly Choice[];
  /** True while `choices` load: a select whose options change while it is open closes itself (issue 687). */
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}

/** A labelled select. */
export function SelectField({ label, value, choices, disabled = false, onChange }: SelectFieldProps): ReactNode {
  const id = useId();
  return (
    <div className="grid w-full gap-1 sm:w-48">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger id={id} className="min-h-11 w-full">
          <SelectValue>{choices.find((choice) => choice.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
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

type SearchFieldProps = Pick<ComponentProps<typeof Input>, 'value' | 'maxLength' | 'onChange'> & {
  readonly label: string;
};

/** A labelled search box, as high as the filters beside it. */
export function SearchField({ label, ...props }: SearchFieldProps): ReactNode {
  const id = useId();
  return (
    <div className="grid w-full gap-1 sm:w-64">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="search" className="min-h-11" {...props} />
    </div>
  );
}

interface DateFieldProps {
  readonly label: string;
  readonly value: string | undefined;
  /** The other end of the range, so the picker cannot reverse it. */
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly onChange: (value: string | undefined) => void;
}

export function DateField({ label, value, min, max, onChange }: DateFieldProps): ReactNode {
  const id = useId();
  return (
    <div className="grid w-full gap-1 sm:w-44">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        className="min-h-11"
        min={min}
        max={max}
        value={value ?? ''}
        onChange={(event) => {
          onChange(event.target.value === '' ? undefined : event.target.value);
        }}
      />
    </div>
  );
}
