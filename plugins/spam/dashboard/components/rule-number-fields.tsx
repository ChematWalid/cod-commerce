import { useLingui } from '@lingui/react';
import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import type { RuleWords } from '../hooks/use-rule-words';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What the user typed, as the number it reads as; text that is no number goes on as typed for the server to refuse. */
const numberOf = (text: string): number | string =>
  text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : text;

const textOfValue = (value: unknown): string =>
  typeof value === 'number' || typeof value === 'string' ? String(value) : '';

interface NumberFieldProps {
  readonly label: string;
  readonly value: unknown;
  readonly min: number;
  readonly max: number;
  readonly disabled: boolean;
  readonly onChange: (value: number | string) => void;
}

/** A whole number; the bounds are the schema's, shown to the user and the browser, enforced by the server. */
export function NumberField(props: NumberFieldProps): ReactNode {
  const id = useId();
  const hintId = useId();
  const { i18n } = useLingui();
  return (
    <div className="grid w-full gap-1 sm:w-40">
      <Label htmlFor={id}>{props.label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        dir="ltr"
        min={props.min}
        max={props.max}
        step={1}
        disabled={props.disabled}
        aria-describedby={hintId}
        value={textOfValue(props.value)}
        onChange={(event) => {
          props.onChange(numberOf(event.target.value));
        }}
      />
      <p id={hintId} className="text-muted-foreground text-xs">
        {i18n._('spam.rule.value-range-hint', { min: props.min, max: props.max })}
      </p>
    </div>
  );
}

interface OptionSelectProps {
  readonly label: string;
  readonly value: string;
  readonly options: readonly string[];
  readonly textOf: (id: string) => string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}

/** One of a few fixed choices (a delivery type, a time window). A stored choice the schema dropped still shows. */
export function OptionSelect(props: OptionSelectProps): ReactNode {
  const offered = props.options.includes(props.value) ? props.options : [...props.options, props.value];
  return (
    <Select
      value={props.value}
      disabled={props.disabled}
      onValueChange={(next) => {
        if (next !== null) props.onChange(next);
      }}
    >
      <SelectTrigger className="w-full sm:w-44" aria-label={props.label}>
        <SelectValue>{props.textOf(props.value)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {offered.map((option) => (
          <SelectItem key={option} value={option}>
            {props.textOf(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface BoundedProps {
  readonly value: unknown;
  readonly min: number;
  readonly max: number;
  readonly disabled: boolean;
  readonly onChange: (value: unknown) => void;
}

/** A from and a to number. */
export function RangeEditor(props: BoundedProps): ReactNode {
  const { i18n } = useLingui();
  const range = isRecord(props.value) ? props.value : {};
  const set = (bound: 'min' | 'max') => (next: number | string) => {
    props.onChange({ ...range, [bound]: next });
  };
  return (
    <div className="flex flex-wrap gap-3">
      <NumberField {...props} label={i18n._('spam.rule.range-from')} value={range['min']} onChange={set('min')} />
      <NumberField {...props} label={i18n._('spam.rule.range-to')} value={range['max']} onChange={set('max')} />
    </div>
  );
}

/** A count and the time window it must happen within. */
export function WindowedEditor(
  props: BoundedProps & { readonly windows: readonly string[]; readonly words: RuleWords },
) {
  const { i18n } = useLingui();
  const current = isRecord(props.value) ? props.value : {};
  const windowId = typeof current['window'] === 'string' ? current['window'] : (props.windows[0] ?? '');
  return (
    <div className="flex flex-wrap items-end gap-3">
      <NumberField
        {...props}
        label={i18n._('spam.rule.windowed-count')}
        value={current['count']}
        onChange={(count) => {
          props.onChange({ ...current, count });
        }}
      />
      <div className="grid gap-1">
        <span className="text-sm font-medium">{i18n._('spam.rule.windowed-window')}</span>
        <OptionSelect
          label={i18n._('spam.rule.windowed-window')}
          value={windowId}
          options={props.windows}
          textOf={(id) => props.words.label('window', id)}
          disabled={props.disabled}
          onChange={(window) => {
            props.onChange({ ...current, window });
          }}
        />
      </div>
    </div>
  );
}
