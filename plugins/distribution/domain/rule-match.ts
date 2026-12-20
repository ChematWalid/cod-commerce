import type { AssignmentRuleDraft } from '@cod/shared';

/** What a rule and the product managers look at on a placed order (D4406). `total` is whole DZD. */
export interface OrderFacts {
  readonly storeId: string;
  readonly wilayaCode: string;
  readonly source: string;
  readonly total: number;
  readonly productIds: readonly string[];
}

const allows = (values: readonly string[] | undefined, value: string): boolean =>
  values === undefined || values.includes(value);

/** Whether `order` meets every condition the rule sets (AND); an absent condition matches anything. */
export function ruleMatches(rule: Pick<AssignmentRuleDraft, 'conditions'>, order: OrderFacts): boolean {
  const { storeIds, wilayaCodes, sources, totalAbove } = rule.conditions;
  return (
    allows(storeIds, order.storeId) &&
    allows(wilayaCodes, order.wilayaCode) &&
    allows(sources, order.source) &&
    (totalAbove === undefined || order.total > totalAbove)
  );
}
