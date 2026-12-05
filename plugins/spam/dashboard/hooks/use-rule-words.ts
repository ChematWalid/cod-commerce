import { useLingui } from '@lingui/react';
import { type LabelKind, labelOf, opLabelOf, type Translate } from '../model/rule-labels';
import type { SummaryWords } from '../model/rule-summary';

/** The shown language's words for the schema's ids, lists and counts, shared by the rules list and the builder. */
export interface RuleWords {
  readonly translate: Translate;
  readonly label: (kind: LabelKind, id: string) => string;
  /** The clauses of a rule's conditions, which all must hold: "a, b and c". */
  readonly joinClauses: (clauses: readonly string[]) => string;
  readonly summary: SummaryWords;
}

export function useRuleWords(): RuleWords {
  const { i18n } = useLingui();
  const translate: Translate = (id) => i18n._(id);
  const label = (kind: LabelKind, id: string): string => labelOf(translate, kind, id);
  const either = new Intl.ListFormat(i18n.locale, { style: 'short', type: 'disjunction' });
  const both = new Intl.ListFormat(i18n.locale, { style: 'short', type: 'conjunction' });
  return {
    translate,
    label,
    joinClauses: (clauses) => both.format(clauses),
    summary: {
      label,
      op: (field, op) => opLabelOf(translate, field, op),
      list: (items) => either.format(items),
      range: (min, max) => i18n._('spam.rule.value-range', { min, max }),
      windowed: (count, window) => i18n._('spam.rule.value-windowed', { count, window }),
    },
  };
}
