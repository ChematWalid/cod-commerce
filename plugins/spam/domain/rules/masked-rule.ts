import {
  MASK_MARK,
  maskPhone,
  SPAM_RULE_SCHEMA,
  type SpamRuleCondition,
  type SpamRuleValueDescriptor,
  type SpamRuleView,
} from '@cod/shared';

/** A buyer name or address value as a caller without `orders.spam.view-phone` sees it: none of it. */
const MASKED_TEXT = `${MASK_MARK}${MASK_MARK}${MASK_MARK}`;
const maskText = (): string => MASKED_TEXT;

/** How each list value of a buyer-data field reads masked; any other type is masked whole. */
const MASKS: Partial<Record<SpamRuleValueDescriptor['type'], (value: string) => string>> = {
  phone_list: maskPhone,
  phone_prefix_list: maskPhone,
  text_list: maskText,
};

const PII_FIELDS = new Map(SPAM_RULE_SCHEMA.fields.filter((field) => field.pii === true).map((f) => [f.id, f]));

function maskedCondition(condition: SpamRuleCondition): SpamRuleCondition {
  const field = PII_FIELDS.get(condition.field);
  if (field === undefined) return condition;
  const type = field.ops.find(({ op }) => op === condition.op)?.value.type;
  const mask = (type === undefined ? undefined : MASKS[type]) ?? maskText;
  const { value } = condition;
  return { ...condition, value: Array.isArray(value) ? value.map((item) => mask(String(item))) : MASKED_TEXT };
}

/**
 * A rule as a caller without `orders.spam.view-phone` on its store sees it (D4510, D4614): the values of every
 * condition on a field `schema.json` marks `pii` are masked, phones through `maskPhone`, names and addresses whole.
 * A masked value fails the draft checks, so saving the rule back is refused, never stored.
 */
export function maskedRuleOf<Rule extends SpamRuleView>(rule: Rule): Rule {
  return { ...rule, conditions: rule.conditions.map(maskedCondition) };
}
