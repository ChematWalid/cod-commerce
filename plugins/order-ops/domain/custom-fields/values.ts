import type { CustomFieldKind, CustomFieldValues } from '@cod/shared';
import { InvalidInputError } from '../errors';

/** What {@link valuesAfter} reads of a field definition. */
export interface ValuedField {
  readonly key: string;
  readonly kind: CustomFieldKind;
  readonly options: readonly string[] | null;
  readonly active: boolean;
}

/** An empty string clears a text or choice value, as the form sends it. */
const fits = ({ kind, options }: ValuedField, value: string | number): boolean => {
  if (kind === 'number') return typeof value === 'number';
  if (typeof value !== 'string') return false;
  return kind === 'text' || value === '' || (options ?? []).includes(value);
};

/**
 * The order's values once `input` is saved: `input` replaces the values of the active fields (a key left out is
 * cleared) and the values of inactive fields stay as they were (D4307).
 *
 * @throws {InvalidInputError} for a key of no active field, or a value of the wrong kind or outside the choices.
 */
export function valuesAfter(
  fields: readonly ValuedField[],
  current: CustomFieldValues,
  input: CustomFieldValues,
): CustomFieldValues {
  const active = new Map(fields.filter((field) => field.active).map((field) => [field.key, field]));
  for (const [key, value] of Object.entries(input)) {
    const field = active.get(key);
    if (field === undefined || !fits(field, value)) throw new InvalidInputError();
  }
  const kept = Object.entries(current).filter(([key]) => !active.has(key));
  return Object.fromEntries([...kept, ...Object.entries(input)]);
}
