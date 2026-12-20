import { type AssignmentRuleView, type AssignmentSummaryMember, idSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  clausesOf,
  draftOfRuleForm,
  EMPTY_RULE_FORM,
  formOfRule,
  ruleErrorsOf,
  targetsOf,
} from '../../../dashboard/model/rule-form';
import { type SentenceWords, sentenceOf } from '../../../dashboard/model/rule-sentence';
import { wilayaMatches, wilayaOptionsOf } from '../../../dashboard/model/wilaya-options';

const rule: AssignmentRuleView = {
  id: '5',
  position: 0,
  name: 'Big Algiers orders',
  enabled: true,
  conditions: { totalAbove: 10000, wilayaCodes: ['16'], sources: ['storefront'], storeIds: [idSchema.parse('1')] },
  targetIds: [idSchema.parse('7'), idSchema.parse('8')],
};

const member = (administratorId: string, name: string | null): AssignmentSummaryMember => ({
  administratorId,
  memberId: `m${administratorId}`,
  name,
  openOrders: 0,
  maxOpenOrders: null,
  state: 'eligible',
});

describe('rule form', () => {
  it('names the conditions of the sentence in order: stores, wilayas, sources, total', () => {
    expect(clausesOf(rule).map(({ kind }) => kind)).toEqual(['stores', 'wilayas', 'sources', 'total']);
    expect(clausesOf({ conditions: { totalAbove: 0 } })).toEqual([{ kind: 'total', values: ['0'] }]);
  });

  it('words the sentence from the clauses in order, one translated part each', () => {
    const words: SentenceWords = {
      translate: (id, { names = '' }) => `${id}=${names}`,
      list: (items) => items.join('|'),
      valueOf: (kind, value) => `${kind}:${value}`,
    };

    expect(sentenceOf(clausesOf(rule), words)).toBe(
      'distribution.clause-stores=stores:1 · distribution.clause-wilayas=wilayas:16 · distribution.clause-sources=sources:storefront · distribution.clause-total=total:10000',
    );
  });

  it('maps a stored rule to the form and back to the same draft', () => {
    const draft = draftOfRuleForm(formOfRule(rule));

    expect(draft).toEqual({ name: rule.name, enabled: true, conditions: rule.conditions, targetIds: rule.targetIds });
  });

  it('asks for a name, one condition and one target', () => {
    expect(ruleErrorsOf(EMPTY_RULE_FORM)).toEqual({
      name: 'distribution.error-rule-name',
      conditions: 'distribution.error-rule-conditions',
      targets: 'distribution.error-rule-targets',
    });
    expect(draftOfRuleForm(EMPTY_RULE_FORM)).toBeNull();
  });

  it('refuses a total that is not a whole number', () => {
    const form = { ...formOfRule(rule), totalAbove: '12.5' };

    expect(ruleErrorsOf(form).totalAbove).toBe('distribution.error-total');
  });

  it('shows a target missing from the team list as unknown instead of failing', () => {
    const targets = targetsOf(['7', '9'], [member('7', 'Amina')]);

    expect(targets).toEqual([
      { id: '7', name: 'Amina' },
      { id: '9', name: null },
    ]);
    expect(targetsOf(['7'], undefined)).toEqual([{ id: '7', name: null }]);
  });

  it('finds a wilaya by either name or code, ignoring accents', () => {
    const algiers = wilayaOptionsOf('fr').find(({ code }) => code === '16');

    expect(algiers).toBeDefined();
    expect(wilayaMatches(algiers ?? { code: '', name: '', otherName: '' }, '16')).toBe(true);
    expect(wilayaMatches(algiers ?? { code: '', name: '', otherName: '' }, 'zzz')).toBe(false);
  });
});
