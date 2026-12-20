import type { SpamRuleView } from '@cod/shared';
import { compileCondition } from './predicates';
import type { RuleSubject } from './subject';

/** What a store's rules say of one submit: the rule that decided it, if any, and the Flag rules it matched before. */
export interface RuleVerdict {
  readonly decided: { readonly action: 'spam' | 'accept'; readonly ruleId: string } | null;
  readonly flaggedBy: readonly string[];
}

/** The verdict of no rule at all. */
export const NO_RULE_VERDICT: RuleVerdict = { decided: null, flaggedBy: [] };

/** True when the rule has conditions and all of them hold; a rule without any never matches. Compiled once per call. */
const matches = ({ conditions }: SpamRuleView, subject: RuleSubject): boolean =>
  conditions.length > 0 && conditions.every((condition) => compileCondition(condition)(subject));

/**
 * Weighs `subject` with a store's `rules` in list order, disabled ones skipped (D4603, D4610 b): the first matching
 * To Spam or Always accept decides and stops; a matching Flag is recorded and the next rules still run.
 */
export function evaluateRules(rules: readonly SpamRuleView[], subject: RuleSubject): RuleVerdict {
  const flaggedBy: string[] = [];
  for (const rule of rules) {
    if (!rule.enabled || !matches(rule, subject)) continue;
    if (rule.action === 'flag') {
      flaggedBy.push(rule.id);
      continue;
    }
    return { decided: { action: rule.action, ruleId: rule.id }, flaggedBy };
  }
  return { decided: null, flaggedBy };
}
