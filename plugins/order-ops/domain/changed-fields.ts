/** The `fields` a patch sets to a value other than the current one, in `fields` order: what an activity row names. */
export function changedFieldsOf<T extends object, K extends keyof T & string>(
  current: T,
  patch: Partial<T>,
  fields: readonly K[],
): K[] {
  return fields.filter((field) => patch[field] !== undefined && patch[field] !== current[field]);
}

/** The part of `patch` that `fields` name. */
export function pickFields<T extends object>(patch: Partial<T>, fields: readonly (keyof T)[]): Partial<T> {
  return Object.fromEntries(fields.map((field) => [field, patch[field]])) as Partial<T>;
}
