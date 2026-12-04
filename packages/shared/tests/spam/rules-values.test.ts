import { describe, expect, it } from 'vitest';
import { SPAM_RULE_ISSUES, SPAM_RULE_LIMITS, SPAM_RULE_SCHEMA } from '../../src';
import { type Condition, codesOf } from './rule-helpers';

describe('numbers: quantity and fill_time', () => {
  it.each([
    [{ field: 'quantity', op: 'gte', value: 5 }, null],
    [{ field: 'quantity', op: 'lte', value: 1 }, null],
    [{ field: 'quantity', op: 'gte', value: 0 }, SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [{ field: 'quantity', op: 'gte', value: 1001 }, SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [{ field: 'quantity', op: 'gte', value: 2.5 }, SPAM_RULE_ISSUES.INVALID_VALUE],
    [{ field: 'quantity', op: 'gte', value: '5' }, SPAM_RULE_ISSUES.INVALID_VALUE],
    [{ field: 'quantity', op: 'between', value: { min: 2, max: 5 } }, null],
    [{ field: 'quantity', op: 'between', value: { min: 5, max: 2 } }, SPAM_RULE_ISSUES.RANGE_INVERTED],
    [{ field: 'quantity', op: 'between', value: { min: 0, max: 2 } }, SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [{ field: 'quantity', op: 'between', value: 3 }, SPAM_RULE_ISSUES.INVALID_VALUE],
    [{ field: 'fill_time', op: 'lte', value: 1 }, null],
    [{ field: 'fill_time', op: 'lte', value: 120 }, null],
    [{ field: 'fill_time', op: 'lte', value: 0 }, SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [{ field: 'fill_time', op: 'lte', value: 121 }, SPAM_RULE_ISSUES.OUT_OF_RANGE],
  ])('%j -> %s', (condition, code) => {
    expect(codesOf([condition])).toEqual(code === null ? [] : [code]);
  });
});

describe('options: delivery, source and app', () => {
  it.each([
    [{ field: 'delivery', op: 'is', value: 'home' }, null],
    [{ field: 'delivery', op: 'is', value: 'desk' }, null],
    [{ field: 'delivery', op: 'is', value: 'stopdesk' }, SPAM_RULE_ISSUES.UNKNOWN_OPTION],
    [{ field: 'delivery', op: 'is', value: ['home'] }, SPAM_RULE_ISSUES.UNKNOWN_OPTION],
    [{ field: 'source', op: 'in_list', value: ['facebook', 'google', 'direct'] }, null],
    [{ field: 'source', op: 'in_list', value: ['myspace'] }, SPAM_RULE_ISSUES.UNKNOWN_OPTION],
    [{ field: 'source', op: 'in_list', value: ['facebook', 'facebook'] }, SPAM_RULE_ISSUES.DUPLICATE_VALUE],
    [{ field: 'source', op: 'in_list', value: [] }, SPAM_RULE_ISSUES.EMPTY_LIST],
    [{ field: 'app', op: 'in_list', value: ['other_app', 'browser', 'messenger', 'telegram'] }, null],
    [{ field: 'app', op: 'in_list', value: ['whatsapp'] }, SPAM_RULE_ISSUES.UNKNOWN_OPTION],
    [{ field: 'app', op: 'in_list', value: 'facebook' }, SPAM_RULE_ISSUES.INVALID_VALUE],
  ])('%j -> %s', (condition, code) => {
    expect(codesOf([condition])).toEqual(code === null ? [] : [code]);
  });
});

describe('device velocity: device_orders and device_phones', () => {
  const orders = (value: unknown): Condition => ({ field: 'device_orders', op: 'gte', value });
  const phones = (value: unknown): Condition => ({ field: 'device_phones', op: 'gte', value });

  it.each([
    [orders({ count: 2, window: '1h' }), null],
    [orders({ count: 50, window: '7d' }), null],
    [orders({ count: 1, window: '1h' }), SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [orders({ count: 51, window: '1h' }), SPAM_RULE_ISSUES.OUT_OF_RANGE],
    [orders({ count: 3, window: '10m' }), SPAM_RULE_ISSUES.UNKNOWN_WINDOW],
    [orders({ count: 3 }), SPAM_RULE_ISSUES.INVALID_VALUE],
    [orders(3), SPAM_RULE_ISSUES.INVALID_VALUE],
    [phones({ count: 20, window: '24h' }), null],
    [phones({ count: 21, window: '24h' }), SPAM_RULE_ISSUES.OUT_OF_RANGE],
  ])('%j -> %s', (condition, code) => {
    expect(codesOf([condition])).toEqual(code === null ? [] : [code]);
  });
});

describe('windows are data', () => {
  it('names every window a field offers in limits.json', () => {
    for (const { ops } of SPAM_RULE_SCHEMA.fields) {
      for (const { value } of ops) {
        if (value.type !== 'windowed_count') continue;
        for (const window of value.windows) expect(SPAM_RULE_LIMITS.windowsMs).toHaveProperty(window);
      }
    }
    expect(SPAM_RULE_LIMITS.windowsMs).toEqual({
      '10m': 600_000,
      '1h': 3_600_000,
      '6h': 21_600_000,
      '24h': 86_400_000,
      '7d': 604_800_000,
    });
  });
});
