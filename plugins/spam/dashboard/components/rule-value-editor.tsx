import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleValueDescriptor } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { RuleWords } from '../hooks/use-rule-words';
import { StringListEditor, ToggleGrid } from './rule-list-editors';
import { NumberField, OptionSelect, RangeEditor, WindowedEditor } from './rule-number-fields';

type ValueType = SpamRuleValueDescriptor['type'];

/** What every value input gets: the schema's value type for the field and op, the value and the way to change it. */
interface EditorProps<Type extends ValueType = ValueType> {
  readonly descriptor: Extract<SpamRuleValueDescriptor, { type: Type }>;
  readonly value: unknown;
  /** The name of the condition's field, to name its inputs. */
  readonly fieldLabel: string;
  readonly disabled: boolean;
  readonly maxListValues: number;
  readonly words: RuleWords;
  readonly onChange: (value: unknown) => void;
}

const numbersOf = (value: unknown): readonly number[] =>
  Array.isArray(value) ? value.filter((item): item is number => typeof item === 'number') : [];

const stringsOf = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function TextsValue(props: EditorProps & { readonly ltr: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <StringListEditor
      value={props.value}
      label={i18n._('spam.rule.value-input', { field: props.fieldLabel })}
      disabled={props.disabled}
      ltr={props.ltr}
      max={props.maxListValues}
      onChange={props.onChange}
    />
  );
}

function WilayasValue(props: EditorProps<'province_list'>): ReactNode {
  const { i18n } = useLingui();
  const { min, max } = props.descriptor;
  return (
    <ToggleGrid
      scrolls
      label={i18n._('spam.rule.value-wilayas')}
      options={Array.from({ length: Math.max(0, max - min + 1) }, (_, offset) => min + offset)}
      picked={numbersOf(props.value)}
      disabled={props.disabled}
      textOf={(number) => <LtrRun>{String(number).padStart(2, '0')}</LtrRun>}
      onChange={props.onChange}
    />
  );
}

function ChoicesValue(props: EditorProps<'enum_list'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <ToggleGrid
      label={i18n._('spam.rule.value-options', { field: props.fieldLabel })}
      options={props.descriptor.options}
      picked={stringsOf(props.value)}
      disabled={props.disabled}
      textOf={(id) => props.words.label('option', id)}
      onChange={props.onChange}
    />
  );
}

function ChoiceValue(props: EditorProps<'enum'>): ReactNode {
  const { i18n } = useLingui();
  const { options } = props.descriptor;
  return (
    <OptionSelect
      label={i18n._('spam.rule.value-options', { field: props.fieldLabel })}
      value={typeof props.value === 'string' ? props.value : (options[0] ?? '')}
      options={options}
      textOf={(id) => props.words.label('option', id)}
      disabled={props.disabled}
      onChange={props.onChange}
    />
  );
}

function NumberValue(props: EditorProps<'int'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <NumberField
      label={i18n._('spam.rule.value-number', { field: props.fieldLabel })}
      value={props.value}
      min={props.descriptor.min}
      max={props.descriptor.max}
      disabled={props.disabled}
      onChange={props.onChange}
    />
  );
}

/** One input per value type of the schema; the compiler fails here when `schema.json` gains a type nothing renders. */
const EDITORS: { [Type in ValueType]: (props: EditorProps<Type>) => ReactNode } = {
  text_list: (props) => <TextsValue {...props} ltr={false} />,
  product_list: (props) => <TextsValue {...props} ltr={false} />,
  phone_list: (props) => <TextsValue {...props} ltr />,
  phone_prefix_list: (props) => <TextsValue {...props} ltr />,
  province_list: WilayasValue,
  enum_list: ChoicesValue,
  enum: ChoiceValue,
  int: NumberValue,
  int_range: (props) => <RangeEditor {...props} {...props.descriptor} />,
  windowed_count: (props) => <WindowedEditor {...props} {...props.descriptor} />,
  none: () => null,
};

/** A value type this build has no input for: the stored value, read-only, so the row never breaks. */
function UnsupportedValue({ value }: { readonly value: unknown }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p className="text-muted-foreground text-sm">
      {i18n._('spam.rule.value-unsupported')} <bdi>{value === undefined ? '' : JSON.stringify(value)}</bdi>
    </p>
  );
}

/**
 * The input of a condition's value, chosen by the schema's value type for its field and op (D4601): a list of
 * texts, phones or prefixes, wilayas, a number, a range, a choice, or a count within a window. A pair the schema does
 * not know, or a type this build has no input for, shows the stored value read-only.
 */
export function RuleValueEditor(
  props: Omit<EditorProps, 'descriptor'> & { readonly descriptor: SpamRuleValueDescriptor | undefined },
): ReactNode {
  const { descriptor } = props;
  const Editor = (descriptor === undefined ? undefined : EDITORS[descriptor.type]) as
    ((editorProps: EditorProps) => ReactNode) | undefined;
  if (descriptor === undefined || Editor === undefined) return <UnsupportedValue value={props.value} />;
  return <Editor {...props} descriptor={descriptor} />;
}
