import { ruleDraftSchema, type SpamRuleAction } from '../../src';

export type Condition = { field: string; op: string; value?: unknown };

export const draftOf = (conditions: Condition[], action: SpamRuleAction = 'spam', name = 'My rule') => ({
  name,
  enabled: true,
  action,
  conditions,
});

/** The refusals of a draft as `[path, code, params]`; empty when it parses. */
export function refusalsOf(input: unknown): [string, string, unknown][] {
  const result = ruleDraftSchema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((found) => [
    found.path.join('.'),
    found.message,
    (found as { params?: unknown }).params,
  ]);
}

export const codesOf = (conditions: Condition[], action: SpamRuleAction = 'spam') =>
  refusalsOf(draftOf(conditions, action)).map(([, code]) => code);

export const many = (count: number, make: (index: number) => unknown) =>
  Array.from({ length: count }, (_, i) => make(i));
