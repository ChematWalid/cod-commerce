import type { PublicOrderDraft, SpamRuleAction, SpamRuleCondition, SpamRuleView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { heldDeviceOf } from '../../domain/held-device';
import { aDraft, evaluatorIn, inputOf, ONE_SUBMIT, TENANT } from '../fakes/evaluator-world';

const IN_ALGIERS: SpamRuleCondition = { field: 'wilaya', op: 'in_list', value: [16] };
const BIG: SpamRuleCondition = { field: 'quantity', op: 'gte', value: 5 };
const THIRD_IN_A_DAY: SpamRuleCondition = { field: 'device_orders', op: 'gte', value: { count: 3, window: '24h' } };
const JUNK = '+213555555555';

let nextId = 7_300_000_000_000_000_000n;
const rule = (action: SpamRuleAction, conditions: SpamRuleCondition[] = [IN_ALGIERS]): SpamRuleView => {
  nextId += 1n;
  return { id: String(nextId), name: action, enabled: true, action, conditions, position: 0 };
};
const ruleReason = ({ id }: SpamRuleView) => ({ code: 'RULE', params: { ruleId: id } });
const units = (quantity: number): PublicOrderDraft => ({ ...aDraft(), orderItems: [{ variantId: '1', quantity }] });
const withOrders24h = (count: number) => ({
  device_orders: { '1h': count, '6h': count, '24h': count, '7d': count },
  device_phones: { '1h': 1, '6h': 1, '24h': 1, '7d': 1 },
});

describe('the spam evaluator with store rules (D4603, D4610 b)', () => {
  it('holds wilaya 16 with 5 units or more for its To Spam rule, with the device, and places 1 unit', async () => {
    // Arrange
    const spam = rule('spam', [IN_ALGIERS, BIG]);
    const { evaluator } = evaluatorIn({ rules: [spam] });

    // Act
    const big = await evaluator.evaluate(TENANT, inputOf(units(5)));
    const small = await evaluator.evaluate(TENANT, inputOf(units(1)));

    // Assert
    expect(big).toEqual({ verdict: 'hold', reasons: [ruleReason(spam)], device: heldDeviceOf(units(5), ONE_SUBMIT) });
    expect(small).toEqual({ verdict: 'accept' });
  });

  it('holds for a To Spam rule at level Off: the merchant wrote it', async () => {
    // Arrange
    const spam = rule('spam');
    const { evaluator } = evaluatorIn({ level: 'off', rules: [spam] });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(verdict).toMatchObject({ verdict: 'hold', reasons: [ruleReason(spam)] });
  });

  it('lets Always accept stop a built-in hold (JUNK_PHONE), never a screening hold', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ rules: [rule('accept')] });

    // Act
    const junk = await evaluator.evaluate(TENANT, inputOf(aDraft('Amina', JUNK)));
    const screened = await evaluator.evaluate(TENANT, inputOf(aDraft('Amina', JUNK), ['RATE_LIMIT_IP']));

    // Assert
    expect(junk).toEqual({ verdict: 'accept' });
    expect(screened).toEqual({
      verdict: 'hold',
      reasons: [{ code: 'RATE_LIMIT_IP' }],
      device: heldDeviceOf(aDraft(), ONE_SUBMIT),
    });
  });

  it('accepts when Always accept comes before a matching To Spam', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ rules: [rule('accept'), rule('spam')] });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(verdict).toEqual({ verdict: 'accept' });
  });

  it('places a flagged order with its risk, kept by a later Always accept', async () => {
    // Arrange
    const flag = rule('flag');
    const { evaluator } = evaluatorIn({ rules: [flag, rule('accept')] });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft('Amina', JUNK)));

    // Assert
    expect(verdict).toEqual({ verdict: 'accept', risk: { level: 'suspicious', reasons: [ruleReason(flag)] } });
  });

  it('drops the flag when the order is held after it: by a later To Spam or a built-in reason', async () => {
    // Arrange
    const flag = rule('flag');
    const spam = rule('spam');

    // Act
    const bySpam = await evaluatorIn({ rules: [flag, spam] }).evaluator.evaluate(TENANT, inputOf(aDraft()));
    const byBuiltIn = await evaluatorIn({ rules: [flag] }).evaluator.evaluate(TENANT, inputOf(aDraft('A', JUNK)));

    // Assert
    expect(bySpam).toMatchObject({ verdict: 'hold', reasons: [ruleReason(spam)] });
    expect(bySpam).not.toHaveProperty('risk');
    expect(byBuiltIn).toMatchObject({ verdict: 'hold', reasons: [{ code: 'JUNK_PHONE' }] });
    expect(byBuiltIn).not.toHaveProperty('risk');
  });

  it('refuses a blocked buyer and spares an allowed one before any rule', async () => {
    // Arrange
    const rules = [rule('spam')];

    // Act
    const blocked = await evaluatorIn({ standing: 'blocked', rules }).evaluator.evaluate(TENANT, inputOf(aDraft()));
    const allowed = await evaluatorIn({ standing: 'allowed', rules }).evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect([blocked, allowed]).toEqual([{ verdict: 'reject' }, { verdict: 'accept' }]);
  });

  it('holds the third submit of a device in 24 h for device_orders 3 or more, not the second', async () => {
    // Arrange
    const velocity = rule('spam', [THIRD_IN_A_DAY]);

    // Act
    const second = evaluatorIn({ rules: [velocity], windows: withOrders24h(2) });
    const third = evaluatorIn({ rules: [velocity], windows: withOrders24h(3) });

    // Assert
    expect(await second.evaluator.evaluate(TENANT, inputOf(aDraft()))).toEqual({ verdict: 'accept' });
    expect(await third.evaluator.evaluate(TENANT, inputOf(aDraft()))).toMatchObject({
      verdict: 'hold',
      reasons: [ruleReason(velocity)],
    });
  });

  it('never matches a velocity condition while velocity is unavailable (fail open)', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({
      counts: null,
      rules: [rule('spam', [{ ...THIRD_IN_A_DAY, value: { count: 2, window: '7d' } }])],
    });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(verdict).toEqual({ verdict: 'accept' });
  });

  it('weighs the built-in reasons alone when the rules cannot be read (fail open)', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ rules: null });

    // Act
    const clean = await evaluator.evaluate(TENANT, inputOf(aDraft()));
    const junk = await evaluator.evaluate(TENANT, inputOf(aDraft('Amina', JUNK)));

    // Assert
    expect(clean).toEqual({ verdict: 'accept' });
    expect(junk).toMatchObject({ verdict: 'hold', reasons: [{ code: 'JUNK_PHONE' }] });
  });
});
