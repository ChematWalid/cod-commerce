import { type AssignmentRuleDraft, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OrderFacts } from '../../domain/rule-match';
import { ruleMatches } from '../../domain/rule-match';

const order: OrderFacts = { storeId: '10', wilayaCode: '16', source: 'storefront', total: 5000, productIds: ['7'] };

const withConditions = (conditions: AssignmentRuleDraft['conditions']) => ({ conditions });

describe('ruleMatches', () => {
  it('matches when every present condition holds', () => {
    // Arrange
    const rule = withConditions({
      storeIds: [toSnowflake('10')],
      wilayaCodes: ['16', '31'],
      sources: ['storefront'],
      totalAbove: 4999,
    });

    // Act / Assert
    expect(ruleMatches(rule, order)).toBe(true);
  });

  it('matches anything on an absent condition', () => {
    // Act / Assert
    expect(ruleMatches(withConditions({ totalAbove: 0 }), order)).toBe(true);
  });

  it('matches every order when the conditions are empty', () => {
    // Act / Assert
    expect(ruleMatches(withConditions({}), order)).toBe(true);
  });

  const failing: [string, AssignmentRuleDraft['conditions']][] = [
    ['store', { storeIds: [toSnowflake('11')], wilayaCodes: ['16'] }],
    ['wilaya', { storeIds: [toSnowflake('10')], wilayaCodes: ['31'] }],
    ['source', { wilayaCodes: ['16'], sources: ['dashboard'] }],
    ['total above (equal is not above)', { wilayaCodes: ['16'], totalAbove: 5000 }],
  ];

  it.each(failing)('refuses when one condition fails: %s', (_name, conditions) => {
    // Act / Assert
    expect(ruleMatches(withConditions(conditions), order)).toBe(false);
  });
});
