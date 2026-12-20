import type { SpamRuleCondition } from '@cod/shared';
import { descriptorOf, fieldOf, type RuleSchema } from './rule-draft';
import type { LabelKind } from './rule-labels';

/** The words a summary is built from; the page fills them from the catalogue and the shown language. */
export interface SummaryWords {
  readonly label: (kind: LabelKind, id: string) => string;
  /** An op's words as the field takes them (`opLabelOf`). */
  readonly op: (field: string, op: string) => string;
  /** A list of values in the shown language ("a, b or c"). */
  readonly list: (items: readonly string[]) => string;
  readonly range: (min: number, max: number) => string;
  readonly windowed: (count: number, windowLabel: string) => string;
}

type Formatter = (value: unknown, words: SummaryWords) => string;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const textsOf = (value: unknown): readonly string[] => (Array.isArray(value) ? value.map((item) => String(item)) : []);

const listOfTexts: Formatter = (value, words) => words.list(textsOf(value));

/** One formatter per value type of the schema; a type this table lacks falls back to the stored value as it is. */
const FORMATTERS: Readonly<Record<string, Formatter | undefined>> = {
  text_list: listOfTexts,
  phone_list: listOfTexts,
  phone_prefix_list: listOfTexts,
  product_list: listOfTexts,
  // A wilaya as its two-digit code.
  province_list: (value, words) => words.list(textsOf(value).map((code) => code.padStart(2, '0'))),
  enum: (value, words) => words.label('option', String(value)),
  enum_list: (value, words) => words.list(textsOf(value).map((id) => words.label('option', id))),
  int: (value) => String(value),
  int_range: (value, words) => (isRecord(value) ? words.range(Number(value['min']), Number(value['max'])) : ''),
  windowed_count: (value, words) =>
    isRecord(value) ? words.windowed(Number(value['count']), words.label('window', String(value['window']))) : '',
  none: () => '',
};

function valueTextOf(type: string | undefined, value: unknown, words: SummaryWords): string {
  const format = type === undefined ? undefined : FORMATTERS[type];
  if (format !== undefined) return format(value, words);
  return value === undefined ? '' : JSON.stringify(value);
}

/**
 * One plain-language clause per condition ("Quantity is at least 5"), from the schema's ids; an id the schema or the
 * catalogue does not know shows as written.
 */
export function clausesOf(
  conditions: readonly SpamRuleCondition[],
  schema: RuleSchema,
  words: SummaryWords,
): readonly string[] {
  return conditions.map(({ field, op, value }) => {
    const type = descriptorOf(fieldOf(schema, field), op)?.type;
    return [words.label('field', field), words.op(field, op), valueTextOf(type, value, words)]
      .filter((part) => part !== '')
      .join(' ');
  });
}
