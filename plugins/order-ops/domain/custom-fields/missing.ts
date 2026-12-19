import type { CustomFieldValues } from '@cod/shared';

/** What {@link missingFieldsOf} reads of a field definition. */
export interface RequirableField {
  readonly key: string;
  readonly required: boolean;
  readonly active: boolean;
}

/**
 * The keys of the required, active fields `values` leaves without a value, in the order given (D4307). An empty string
 * counts as no value; a value for an inactive field is kept but never required. P4.S2's list flag uses it too.
 */
export function missingFieldsOf(fields: readonly RequirableField[], values: CustomFieldValues): string[] {
  return fields
    .filter(({ key, required, active }) => required && active && (values[key] ?? '') === '')
    .map(({ key }) => key);
}
