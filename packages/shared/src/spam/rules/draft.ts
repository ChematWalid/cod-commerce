import { z } from 'zod';
import { SPAM_RULE_LIMITS, SPAM_RULE_SCHEMA } from './files';
import { SPAM_RULE_ISSUES, type SpamRuleIssue, valueIssue } from './values';

/** What a matching rule does: hold the order (To Spam), flag it as suspicious, or always accept it (D4603). */
export const SPAM_RULE_ACTIONS = ['spam', 'flag', 'accept'] as const;

/** One of {@link SPAM_RULE_ACTIONS}. */
export type SpamRuleAction = (typeof SPAM_RULE_ACTIONS)[number];

/** One condition as written: a field of the schema, one of its ops and the value that op takes. */
const conditionSchema = z.strictObject({ field: z.string(), op: z.string(), value: z.unknown().optional() });

/** A condition of a rule; `value` is checked against the schema's value type for its field and op. */
export type SpamRuleCondition = z.output<typeof conditionSchema>;

const FIELDS_BY_ID = new Map(SPAM_RULE_SCHEMA.fields.map((field) => [field.id, field]));

/** The refusal of one condition, or `null`; `action` decides whether a field that cannot hold is allowed. */
function conditionIssue(condition: SpamRuleCondition, action: SpamRuleAction): SpamRuleIssue | null {
  const field = FIELDS_BY_ID.get(condition.field);
  if (field === undefined) return { code: SPAM_RULE_ISSUES.UNKNOWN_FIELD, params: { field: condition.field } };
  if (action === 'spam' && !field.canHold) {
    return { code: SPAM_RULE_ISSUES.FIELD_CANNOT_HOLD, params: { field: field.id } };
  }
  if (!field.available) {
    return { code: SPAM_RULE_ISSUES.FIELD_UNAVAILABLE, params: { field: field.id, needs: field.needs ?? '' } };
  }
  const op = field.ops.find(({ op: id }) => id === condition.op);
  if (op === undefined) return { code: SPAM_RULE_ISSUES.UNKNOWN_OP, params: { field: field.id, op: condition.op } };
  return valueIssue(op.value, condition.value);
}

/**
 * A rule as the merchant writes it (data-model.md "Spam rules"): a name, on or off, what it does and its conditions,
 * all of which must hold. A refusal is a custom issue whose `message` is a {@link SPAM_RULE_ISSUES} code and whose
 * `params` fill the translated text; an unavailable field is refused, never saved to match nothing (D4601).
 */
export const ruleDraftSchema = z
  .strictObject({
    name: z.string().trim(),
    enabled: z.boolean(),
    action: z.enum(SPAM_RULE_ACTIONS),
    conditions: z.array(conditionSchema),
  })
  .superRefine((draft, context) => {
    const refuse = (path: (string | number)[], { code, params }: SpamRuleIssue): void => {
      context.addIssue({ code: 'custom', message: code, path, params });
    };
    const { nameMax, maxConditions } = SPAM_RULE_LIMITS;
    if (draft.name === '') refuse(['name'], { code: SPAM_RULE_ISSUES.NAME_REQUIRED });
    if (draft.name.length > nameMax)
      refuse(['name'], { code: SPAM_RULE_ISSUES.NAME_TOO_LONG, params: { max: nameMax } });
    if (draft.conditions.length === 0) refuse(['conditions'], { code: SPAM_RULE_ISSUES.NO_CONDITIONS });
    if (draft.conditions.length > maxConditions) {
      refuse(['conditions'], { code: SPAM_RULE_ISSUES.TOO_MANY_CONDITIONS, params: { max: maxConditions } });
      return;
    }
    draft.conditions.forEach((condition, index) => {
      const found = conditionIssue(condition, draft.action);
      if (found !== null) refuse(['conditions', index, 'value'], found);
    });
  });

/** A parsed rule draft. */
export type SpamRuleDraft = z.output<typeof ruleDraftSchema>;

/** True when a condition is on a field `schema.json` marks as buyer data (`pii`), so its matches name buyers (D4614). */
export const touchesBuyerData = ({ conditions }: Pick<SpamRuleDraft, 'conditions'>): boolean =>
  conditions.some(({ field }) => FIELDS_BY_ID.get(field)?.pii === true);

/** The characters of every text value of the draft's lists, the measure of `maxListCharsBusiness` (D4615). */
export const listCharsOf = ({ conditions }: Pick<SpamRuleDraft, 'conditions'>): number =>
  conditions.reduce(
    (sum, { value }) =>
      Array.isArray(value)
        ? value.reduce((chars: number, item: unknown) => chars + (typeof item === 'string' ? item.length : 0), sum)
        : sum,
    0,
  );
