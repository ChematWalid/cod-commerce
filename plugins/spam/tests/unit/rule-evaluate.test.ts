import type { SpamRuleAction, SpamRuleCondition, SpamRuleView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { evaluateRules } from '../../domain/rules/evaluate';
import type { RuleSubject } from '../../domain/rules/subject';
import { countedList } from '../fakes/counted-list';

const SUBJECT: RuleSubject = {
  name: 'Amina Benali',
  address: null,
  phoneE164: '+213555123456',
  wilayaCode: 16,
  quantity: 5,
  delivery: 'home',
  source: 'direct',
  fillSeconds: 9,
  app: 'browser',
  velocity: null,
};

const IN_ALGIERS: SpamRuleCondition = { field: 'wilaya', op: 'in_list', value: [16] };
const BIG: SpamRuleCondition = { field: 'quantity', op: 'gte', value: 5 };
const IN_ORAN: SpamRuleCondition = { field: 'wilaya', op: 'in_list', value: [31] };

let nextId = 0;
const rule = (action: SpamRuleAction, conditions: SpamRuleCondition[] = [IN_ALGIERS], enabled = true): SpamRuleView => {
  nextId += 1;
  return { id: String(nextId), name: `rule ${String(nextId)}`, enabled, action, conditions, position: nextId };
};

describe('rule evaluation (D4603, D4610 b)', () => {
  it('decides To Spam when every condition holds: wilaya 16 and quantity 5 or more', () => {
    // Arrange
    const spam = rule('spam', [IN_ALGIERS, BIG]);

    // Act
    const big = evaluateRules([spam], SUBJECT);
    const small = evaluateRules([spam], { ...SUBJECT, quantity: 4 });

    // Assert
    expect(big).toEqual({ decided: { action: 'spam', ruleId: spam.id }, flaggedBy: [] });
    expect(small).toEqual({ decided: null, flaggedBy: [] });
  });

  it('lets the first matching rule decide, in list order', () => {
    // Arrange
    const accept = rule('accept');
    const spam = rule('spam');

    // Act
    const acceptFirst = evaluateRules([accept, spam], SUBJECT);
    const spamFirst = evaluateRules([spam, accept], SUBJECT);

    // Assert
    expect(acceptFirst.decided).toEqual({ action: 'accept', ruleId: accept.id });
    expect(spamFirst.decided).toEqual({ action: 'spam', ruleId: spam.id });
  });

  it('skips a rule that does not match or is disabled', () => {
    // Arrange
    const other = rule('spam', [IN_ORAN]);
    const off = rule('spam', [IN_ALGIERS], false);
    const accept = rule('accept');

    // Act
    const verdict = evaluateRules([other, off, accept], SUBJECT);

    // Assert
    expect(verdict).toEqual({ decided: { action: 'accept', ruleId: accept.id }, flaggedBy: [] });
  });

  it('records a Flag and goes on: a later To Spam still decides, a later Always accept keeps the flags', () => {
    // Arrange
    const flag = rule('flag');
    const second = rule('flag', [BIG]);
    const spam = rule('spam');
    const accept = rule('accept');

    // Act
    const thenSpam = evaluateRules([flag, second, spam], SUBJECT);
    const thenAccept = evaluateRules([flag, accept], SUBJECT);
    const alone = evaluateRules([flag], SUBJECT);

    // Assert
    expect(thenSpam).toEqual({ decided: { action: 'spam', ruleId: spam.id }, flaggedBy: [flag.id, second.id] });
    expect(thenAccept).toEqual({ decided: { action: 'accept', ruleId: accept.id }, flaggedBy: [flag.id] });
    expect(alone).toEqual({ decided: null, flaggedBy: [flag.id] });
  });

  it('never matches a rule without conditions', () => {
    expect(evaluateRules([rule('spam', [])], SUBJECT)).toEqual({ decided: null, flaggedBy: [] });
  });

  it('holds the third submit of a device in 24 h, not the second (device_orders 3 or more)', () => {
    // Arrange
    const velocity = rule('spam', [{ field: 'device_orders', op: 'gte', value: { count: 3, window: '24h' } }]);
    const withSubmits = (count: number): RuleSubject => ({
      ...SUBJECT,
      velocity: { device_orders: { '24h': count }, device_phones: { '24h': 1 } },
    });

    // Act
    const second = evaluateRules([velocity], withSubmits(2));
    const third = evaluateRules([velocity], withSubmits(3));

    // Assert
    expect(second.decided).toBeNull();
    expect(third.decided).toEqual({ action: 'spam', ruleId: velocity.id });
  });

  it('prepares each list value once per submit, never once per use', () => {
    // Arrange
    const { list, reads } = countedList(['karim', 'zzz', 'yyy']);
    const named = rule('spam', [{ field: 'name', op: 'contains', value: list }]);

    // Act
    const verdict = evaluateRules([named], SUBJECT);

    // Assert
    expect(verdict.decided).toBeNull();
    expect(reads()).toBe(3);
  });
});
