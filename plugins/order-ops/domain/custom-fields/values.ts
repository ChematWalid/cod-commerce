import type { CustomFieldKind, CustomFieldValues } from '@cod/shared';
import { InvalidInputError } from '../errors';

/** What {@link valuesAfter} and {@link currentValuesOf} read of a field definition. */
export interface ValuedField {
  readonly key: string;
  readonly kind: CustomFieldKind;
  readonly options: readonly string[] | null;
  readonly active: boolean;
}

const CLEARED = '';

const fits = ({ kind, options }: ValuedField, value: string | number): boolean => {
  if (value === CLEARED) return true;
  if (kind === 'number') return typeof value === 'number';
  if (typeof value !== 'string') return false;
  return kind === 'text' || (options ?? []).includes(value);
};

/**
 * The order's values once `input` is saved: each key of `input` takes its new value, or loses it when that is empty;
 * every other value stays as it is now.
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
  const merged = Object.entries({ ...currentValuesOf(fields, current), ...input });
  return Object.fromEntries(merged.filter(([, value]) => value !== CLEARED));
}

/**
 * `values` as the fields take them now, so a form that sends back what it read is never refused: a key of no field, or
 * an active field's value of another kind or outside its choices (a choice removed since), is dropped. An inactive
 * field's value is kept (D4307).
 */
export function currentValuesOf(fields: readonly ValuedField[], values: CustomFieldValues): CustomFieldValues {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => {
      const field = byKey.get(key);
      return field !== undefined && (!field.active || fits(field, value));
    }),
  );
}
