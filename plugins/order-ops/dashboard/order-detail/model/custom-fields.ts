import type { CustomFieldDefinitionDto } from '../dto';

/** A field's label in the display language: Arabic in Arabic, else English. */
export const fieldLabelOf = (field: CustomFieldDefinitionDto, language: string): string =>
  language.split(/[-_]/)[0] === 'ar' ? field.label.ar : field.label.en;

/** The active fields of the business, in their order. */
export const activeFieldsOf = (fields: readonly CustomFieldDefinitionDto[]): readonly CustomFieldDefinitionDto[] =>
  fields.filter((field) => field.active).toSorted((a, b) => a.sortOrder - b.sortOrder);

/** The labels of the fields the server says the order still lacks; a key without a definition shows as the key. */
export function missingLabelsOf(
  fields: readonly CustomFieldDefinitionDto[],
  missingKeys: readonly string[],
  language: string,
): readonly string[] {
  return missingKeys.map((key) => {
    const field = fields.find((candidate) => candidate.key === key);
    return field === undefined ? key : fieldLabelOf(field, language);
  });
}

type FieldValues = Readonly<Record<string, string | number>>;

/** The typed values that differ from the `stored` ones, a number field as a number; an empty text clears. */
export function changedValuesOf(
  fields: readonly CustomFieldDefinitionDto[],
  stored: FieldValues,
  typed: Readonly<Record<string, string>>,
): FieldValues {
  const entries = fields.flatMap((field): [string, string | number][] => {
    const text = (typed[field.key] ?? '').trim();
    const value = field.kind === 'number' && text !== '' ? Number(text) : text;
    return field.key in typed && value !== (stored[field.key] ?? '') ? [[field.key, value]] : [];
  });
  return Object.fromEntries(entries);
}

/** Whether every number field holds a number (text boxes hand strings over). */
export function numberFieldsValid(
  fields: readonly CustomFieldDefinitionDto[],
  typed: Readonly<Record<string, string>>,
): boolean {
  return fields.every((field) => {
    const text = (typed[field.key] ?? '').trim();
    return field.kind !== 'number' || text === '' || Number.isFinite(Number(text));
  });
}
