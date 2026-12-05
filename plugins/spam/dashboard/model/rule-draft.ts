import type {
  SpamRuleAction,
  SpamRuleDraft,
  SpamRuleField,
  SpamRuleSchemaView,
  SpamRuleValueDescriptor,
  SpamRuleView,
} from '@cod/shared';

export type RuleSchema = SpamRuleSchemaView['schema'];

/** A condition being edited: the saved ones plus a `key` minted once, so a row keeps its input when another goes. */
export interface ConditionForm {
  readonly key: string;
  readonly field: string;
  readonly op: string;
  readonly value?: unknown;
}

/** A rule being edited. Everything the server checks (lengths, ranges, lists) is left to it (ADR 0017). */
export interface RuleForm {
  readonly name: string;
  readonly enabled: boolean;
  readonly action: SpamRuleAction;
  readonly conditions: readonly ConditionForm[];
}

/** Mints a key for a new row (`crypto.randomUUID` in the page, a counter in tests). */
export type MintKey = () => string;

/** The field with this id, or `undefined` when the schema (a newer or older one) does not know it. */
export const fieldOf = (schema: RuleSchema, id: string): SpamRuleField | undefined =>
  schema.fields.find((field) => field.id === id);

/** The value type of `op` on `field`; `undefined` for a field or op the schema does not know. */
export const descriptorOf = (field: SpamRuleField | undefined, op: string): SpamRuleValueDescriptor | undefined =>
  field?.ops.find((candidate) => candidate.op === op)?.value;

/** The value a fresh condition of this type starts with: empty, or the lowest allowed. */
export function defaultValueOf(descriptor: SpamRuleValueDescriptor | undefined): unknown {
  switch (descriptor?.type) {
    case 'int':
      return descriptor.min;
    case 'int_range':
      return { min: descriptor.min, max: descriptor.max };
    case 'enum':
      return descriptor.options[0];
    case 'windowed_count':
      return { count: descriptor.min, window: descriptor.windows[0] };
    case 'none':
    case undefined:
      return undefined;
    default:
      return [];
  }
}

/** A condition on `field`, on its first op, with that op's starting value. */
export function conditionOn(field: SpamRuleField, key: string): ConditionForm {
  const [first] = field.ops;
  return { key, field: field.id, op: first?.op ?? '', value: defaultValueOf(first?.value) };
}

/** The field a new row starts on: the first one the engine can evaluate. */
export const firstAvailableField = (schema: RuleSchema): SpamRuleField | undefined =>
  schema.fields.find((field) => field.available);

/** A new rule: on, flagging (the gentlest action), with one row on the first available field. */
export function emptyForm(schema: RuleSchema, mint: MintKey): RuleForm {
  const first = firstAvailableField(schema);
  return {
    name: '',
    enabled: true,
    action: 'flag',
    conditions: first === undefined ? [] : [conditionOn(first, mint())],
  };
}

/** The form of a saved rule or a ready-made one, every row with a key of its own. */
export function formOf(draft: SpamRuleDraft, mint: MintKey): RuleForm {
  return {
    name: draft.name,
    enabled: draft.enabled,
    action: draft.action,
    conditions: draft.conditions.map((condition) => ({ ...condition, key: mint() })),
  };
}

/** A saved rule as the body `PUT /spam/rules/<id>` takes it, with `enabled` set (the switch of the list). */
export const draftOfView = (rule: SpamRuleView, enabled: boolean): SpamRuleDraft => ({
  name: rule.name,
  enabled,
  action: rule.action,
  conditions: rule.conditions,
});

/** The body `POST`/`PUT /spam/rules` takes: the form without its row keys. */
export function draftOf(form: RuleForm): SpamRuleDraft {
  return {
    name: form.name.trim(),
    enabled: form.enabled,
    action: form.action,
    conditions: form.conditions.map(({ field, op, value }) =>
      value === undefined ? { field, op } : { field, op, value },
    ),
  };
}

/** Whether `form` differs from `saved` in anything the server stores (row keys and spaces around the name do not). */
export const isChanged = (form: RuleForm, saved: RuleForm): boolean =>
  JSON.stringify(draftOf(form)) !== JSON.stringify(draftOf(saved));

/** Whether another row may be added under the schema's cap. */
export const canAddCondition = (form: RuleForm, maxConditions: number): boolean =>
  form.conditions.length < maxConditions;

/** Adds a row on the first available field. */
export function withAddedCondition(form: RuleForm, schema: RuleSchema, mint: MintKey): RuleForm {
  const first = firstAvailableField(schema);
  if (first === undefined) return form;
  return { ...form, conditions: [...form.conditions, conditionOn(first, mint())] };
}

export const withoutCondition = (form: RuleForm, key: string): RuleForm => ({
  ...form,
  conditions: form.conditions.filter((condition) => condition.key !== key),
});

const withCondition = (form: RuleForm, key: string, change: (condition: ConditionForm) => ConditionForm): RuleForm => ({
  ...form,
  conditions: form.conditions.map((condition) => (condition.key === key ? change(condition) : condition)),
});

/** A row moved to another field: its first op and that op's starting value. */
export const withField = (form: RuleForm, key: string, field: SpamRuleField): RuleForm =>
  withCondition(form, key, (condition) => conditionOn(field, condition.key));

/** A row moved to another op of its field; the value is kept while the new op takes the same kind of value. */
export function withOp(form: RuleForm, key: string, field: SpamRuleField | undefined, op: string): RuleForm {
  return withCondition(form, key, (condition) => {
    const before = descriptorOf(field, condition.op);
    const after = descriptorOf(field, op);
    const kept = JSON.stringify(before) === JSON.stringify(after);
    return { ...condition, op, value: kept ? condition.value : defaultValueOf(after) };
  });
}

export const withValue = (form: RuleForm, key: string, value: unknown): RuleForm =>
  withCondition(form, key, (condition) => ({ ...condition, value }));

/** Ids of the fields in `form` that a To Spam rule may not use. */
export function fieldsThatCannotHold(form: RuleForm, schema: RuleSchema): readonly string[] {
  const ids = form.conditions
    .filter(({ field }) => fieldOf(schema, field)?.canHold === false)
    .map(({ field }) => field);
  return [...new Set(ids)];
}

/** The fields of one group of the schema, in schema order. */
export const fieldsInGroup = (schema: RuleSchema, group: string): readonly SpamRuleField[] =>
  schema.fields.filter((field) => field.group === group);
