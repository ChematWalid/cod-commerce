import { ruleDraftSchema, type SpamRuleView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { maskedRuleOf } from '../../domain/rules/masked-rule';

const RULE: SpamRuleView = {
  id: '1',
  position: 0,
  name: 'Known spammers',
  enabled: true,
  action: 'spam',
  conditions: [
    { field: 'phone', op: 'in_list', value: ['+213555123411', '0661223344'] },
    { field: 'phone', op: 'starts_with', value: ['+2135551234'] },
    { field: 'name', op: 'contains', value: ['Karim Test'] },
    { field: 'address', op: 'contains_word', value: ['Bab'] },
    { field: 'wilaya', op: 'in_list', value: [16] },
  ],
};

describe('masked spam rule (D4614)', () => {
  it('masks phones through maskPhone and names and addresses whole, leaving other fields as saved', () => {
    // Act
    const masked = maskedRuleOf(RULE);

    // Assert
    expect(masked.conditions.map((condition) => condition.value)).toEqual([
      ['0555 •• •• 11', '•• •• 44'],
      ['0555 •• •• 34'],
      ['•••'],
      ['•••'],
      [16],
    ]);
    expect({ ...masked, conditions: [] }).toEqual({ ...RULE, conditions: [] });
  });

  it('cannot be saved back: every masked buyer-data condition fails the draft checks', () => {
    // Arrange
    const { name, enabled, action, conditions } = maskedRuleOf(RULE);

    // Act
    const parsed = ruleDraftSchema.safeParse({ name, enabled, action, conditions });

    // Assert
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'conditions.0.value',
      'conditions.1.value',
      'conditions.2.value',
      'conditions.3.value',
    ]);
  });
});
