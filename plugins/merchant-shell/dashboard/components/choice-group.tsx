import type { Words } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { ErrorText } from './error-text';

interface ChoiceGroupProps<Value extends string> {
  readonly legendId: string;
  readonly legendValues?: Words['values'];
  readonly value: Value | undefined;
  readonly labelIds: Readonly<Record<Value, string>>;
  readonly disabled?: boolean;
  readonly errorId?: string | undefined;
  readonly onChange: (value: Value) => void;
  readonly testId?: string;
}

/** One labelled radio group whose values are the keys of `labelIds`; no value means none is chosen yet. */
export function ChoiceGroup<Value extends string>(props: ChoiceGroupProps<Value>): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const values = Object.keys(props.labelIds) as Value[];
  const error = props.errorId === undefined ? undefined : `${baseId}-error`;
  return (
    <fieldset className="grid gap-2" data-testid={props.testId} aria-describedby={error}>
      <legend className="mb-1 text-sm font-medium">{i18n._(props.legendId, props.legendValues)}</legend>
      <RadioGroup
        value={props.value ?? ''}
        disabled={props.disabled ?? false}
        onValueChange={(next) => {
          const chosen = values.find((value) => value === next);
          if (chosen !== undefined) props.onChange(chosen);
        }}
      >
        {values.map((value) => (
          <div key={value} className="flex min-h-11 items-center gap-2">
            <RadioGroupItem id={`${baseId}-${value}`} value={value} />
            <Label htmlFor={`${baseId}-${value}`} className="font-normal">
              {i18n._(props.labelIds[value])}
            </Label>
          </div>
        ))}
      </RadioGroup>
      {props.errorId !== undefined && <ErrorText id={error}>{i18n._(props.errorId)}</ErrorText>}
    </fieldset>
  );
}
