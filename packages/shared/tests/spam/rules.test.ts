import { describe, expect, it } from 'vitest';
import {
  listCharsOf,
  ruleDraftSchema,
  SPAM_RULE_ISSUES,
  SPAM_RULE_LIMITS,
  SPAM_RULE_SCHEMA,
  SPAM_RULE_TEMPLATES,
  touchesBuyerData,
  WILAYA_COUNT,
} from '../../src';

import { type Condition, codesOf, draftOf, many, refusalsOf } from './rule-helpers';

describe('the rule schema files (D4601)', () => {
  it('parses at load and marks every field available or needing something', () => {
    const idsOf = (on: boolean) =>
      SPAM_RULE_SCHEMA.fields.filter(({ available }) => available === on).map(({ id }) => id);
    expect(idsOf(false).sort()).toEqual([
      'delivered',
      'device_ad_clicks',
      'ip_orders',
      'network',
      'product',
      'returned',
      'shared_link',
    ]);
    expect(idsOf(true).sort()).toEqual([
      'address',
      'app',
      'delivery',
      'device_orders',
      'device_phones',
      'fill_time',
      'name',
      'phone',
      'quantity',
      'source',
      'wilaya',
    ]);
  });

  it('keeps the documented limits', () => {
    expect(SPAM_RULE_LIMITS).toMatchObject({
      maxRules: 25,
      maxConditions: 10,
      maxListValues: 500,
      maxListChars: 20000,
      maxListCharsBusiness: 60000,
      maxValueChars: 100,
      nameMax: 60,
      minContains: 3,
      minWord: 2,
      minPhonePrefix: 4,
    });
    expect(SPAM_RULE_LIMITS.quality).toEqual({
      thinOrders: 30,
      minDecided: 5,
      minMatchedForShare: 3,
      deliveredShare: 0.2,
      broadShare: 0.3,
      sampleMax: 500,
      sampleDays: 90,
    });
  });

  it('lets the province range follow the number of wilayas (D3123)', () => {
    const wilaya = SPAM_RULE_SCHEMA.fields.find(({ id }) => id === 'wilaya');
    expect(wilaya?.ops[0]?.value).toMatchObject({ type: 'province_list', min: 1, max: WILAYA_COUNT });
  });

  it('only lets ip_orders flag or accept', () => {
    expect(SPAM_RULE_SCHEMA.fields.filter(({ canHold }) => !canHold).map(({ id }) => id)).toEqual(['ip_orders']);
  });
});

describe('ready-made rules (D4607)', () => {
  it.each(SPAM_RULE_TEMPLATES.map((template) => [template.id, template.rule] as const))(
    '%s is a valid rule draft',
    (_id, rule) => {
      expect(refusalsOf(rule)).toEqual([]);
    },
  );

  it('has unique ids and uses only available fields', () => {
    expect(new Set(SPAM_RULE_TEMPLATES.map(({ id }) => id)).size).toBe(SPAM_RULE_TEMPLATES.length);
    const available = new Set(SPAM_RULE_SCHEMA.fields.filter(({ available: on }) => on).map(({ id }) => id));
    for (const { rule } of SPAM_RULE_TEMPLATES) {
      for (const { field } of rule.conditions) expect(available.has(field)).toBe(true);
    }
  });
});

describe('ruleDraftSchema: the rule as a whole', () => {
  const ok: Condition = { field: 'quantity', op: 'gte', value: 5 };

  it('accepts a valid rule and trims its name', () => {
    const parsed = ruleDraftSchema.parse(draftOf([ok], 'flag', '  Big orders  '));
    expect(parsed.name).toBe('Big orders');
  });

  it('refuses a name of 61 characters and takes 60', () => {
    expect(refusalsOf(draftOf([ok], 'spam', 'a'.repeat(61)))).toEqual([
      ['name', SPAM_RULE_ISSUES.NAME_TOO_LONG, { max: 60 }],
    ]);
    expect(refusalsOf(draftOf([ok], 'spam', 'a'.repeat(60)))).toEqual([]);
  });

  it('refuses a blank name', () => {
    expect(refusalsOf(draftOf([ok], 'spam', '   '))).toEqual([['name', SPAM_RULE_ISSUES.NAME_REQUIRED, undefined]]);
  });

  it('refuses no condition, and 11 conditions with 10 allowed', () => {
    expect(codesOf([])).toEqual([SPAM_RULE_ISSUES.NO_CONDITIONS]);
    expect(codesOf(many(10, () => ok) as Condition[])).toEqual([]);
    expect(refusalsOf(draftOf(many(11, () => ok) as Condition[]))).toEqual([
      ['conditions', SPAM_RULE_ISSUES.TOO_MANY_CONDITIONS, { max: 10 }],
    ]);
  });

  it('refuses an unknown action and an extra key', () => {
    expect(ruleDraftSchema.safeParse({ ...draftOf([ok]), action: 'ban' }).success).toBe(false);
    expect(ruleDraftSchema.safeParse({ ...draftOf([ok]), extra: 1 }).success).toBe(false);
  });

  it('points a refusal at the condition and names the field', () => {
    expect(refusalsOf(draftOf([ok, { field: 'colour', op: 'is', value: 'red' }]))).toEqual([
      ['conditions.1.value', SPAM_RULE_ISSUES.UNKNOWN_FIELD, { field: 'colour' }],
    ]);
  });

  it('refuses an op the field does not have', () => {
    expect(codesOf([{ field: 'quantity', op: 'contains', value: 5 }])).toEqual([SPAM_RULE_ISSUES.UNKNOWN_OP]);
  });
});

describe('ruleDraftSchema: unavailable fields and fields that cannot hold', () => {
  it.each([
    [{ field: 'product', op: 'has_any', value: ['1234567890123456'] }, 'product'],
    [{ field: 'delivered', op: 'gte', value: 2 }, 'delivered'],
    [{ field: 'returned', op: 'gte', value: 2 }, 'returned'],
    [{ field: 'shared_link', op: 'gte', value: { count: 2, window: '1h' } }, 'shared_link'],
    [{ field: 'device_ad_clicks', op: 'gte', value: { count: 2, window: '6h' } }, 'device_ad_clicks'],
    [{ field: 'ip_orders', op: 'gte', value: { count: 2, window: '1h' } }, 'ip_orders'],
    [{ field: 'network', op: 'abroad' }, 'network'],
  ])('refuses %j with its reason, whatever the action', (condition, field) => {
    for (const action of ['spam', 'flag', 'accept'] as const) {
      const [refusal] = refusalsOf(draftOf([condition], action));
      const code =
        field === 'ip_orders' && action === 'spam'
          ? SPAM_RULE_ISSUES.FIELD_CANNOT_HOLD
          : SPAM_RULE_ISSUES.FIELD_UNAVAILABLE;
      expect(refusal?.[1]).toBe(code);
      expect(refusal?.[2]).toMatchObject({ field });
    }
  });

  it('refuses To Spam on a field that cannot hold, named by the schema data', () => {
    expect(SPAM_RULE_SCHEMA.fields.filter(({ canHold }) => !canHold).map(({ id }) => id)).toEqual(['ip_orders']);
    expect(refusalsOf(draftOf([{ field: 'ip_orders', op: 'gte', value: { count: 2, window: '1h' } }], 'spam'))).toEqual(
      [['conditions.0.value', SPAM_RULE_ISSUES.FIELD_CANNOT_HOLD, { field: 'ip_orders' }]],
    );
  });
});

describe('text lists: name and address', () => {
  const contains = (value: unknown): Condition => ({ field: 'name', op: 'contains', value });
  const word = (value: unknown): Condition => ({ field: 'address', op: 'contains_word', value });

  it('takes texts of 3 characters or more for contains and 2 for contains_word', () => {
    expect(codesOf([contains(['abc'])])).toEqual([]);
    expect(codesOf([contains(['ab'])])).toEqual([SPAM_RULE_ISSUES.VALUE_TOO_SHORT]);
    expect(codesOf([word(['ab'])])).toEqual([]);
    expect(codesOf([word(['a'])])).toEqual([SPAM_RULE_ISSUES.VALUE_TOO_SHORT]);
  });

  it('refuses a value of 101 characters, takes 100', () => {
    expect(codesOf([contains(['a'.repeat(100)])])).toEqual([]);
    expect(codesOf([contains(['a'.repeat(101)])])).toEqual([SPAM_RULE_ISSUES.VALUE_TOO_LONG]);
  });

  it('refuses 501 values, takes 500', () => {
    const texts = (count: number) => many(count, (i) => `v${String(i).padStart(4, '0')}`);
    expect(codesOf([contains(texts(500))])).toEqual([]);
    expect(codesOf([contains(texts(501))])).toEqual([SPAM_RULE_ISSUES.LIST_TOO_LONG]);
  });

  it('refuses a list over 20000 characters', () => {
    const texts = many(250, (i) => `${String(i).padStart(3, '0')}${'x'.repeat(97)}`);
    expect(codesOf([contains(texts)])).toEqual([SPAM_RULE_ISSUES.LIST_TOO_LARGE]);
  });

  it('refuses an empty list, a blank value, a duplicate by folding and a non-list', () => {
    expect(codesOf([contains([])])).toEqual([SPAM_RULE_ISSUES.EMPTY_LIST]);
    expect(codesOf([contains(['   '])])).toEqual([SPAM_RULE_ISSUES.EMPTY_VALUE]);
    expect(codesOf([contains(['Red', 'red'])])).toEqual([SPAM_RULE_ISSUES.DUPLICATE_VALUE]);
    expect(codesOf([contains('abc')])).toEqual([SPAM_RULE_ISSUES.INVALID_VALUE]);
    expect(codesOf([contains([1])])).toEqual([SPAM_RULE_ISSUES.INVALID_VALUE]);
    expect(codesOf([{ field: 'name', op: 'contains' }])).toEqual([SPAM_RULE_ISSUES.INVALID_VALUE]);
  });
});

describe('phone lists', () => {
  const inList = (value: unknown): Condition => ({ field: 'phone', op: 'in_list', value });
  const startsWith = (value: unknown): Condition => ({ field: 'phone', op: 'starts_with', value });

  it('takes numbers in any typed format and refuses an invalid one', () => {
    expect(codesOf([inList(['0551234567', '+213661234567'])])).toEqual([]);
    expect(codesOf([inList(['12345'])])).toEqual([SPAM_RULE_ISSUES.INVALID_PHONE]);
  });

  it('refuses the same number typed two ways', () => {
    expect(codesOf([inList(['0551234567', '+213551234567'])])).toEqual([SPAM_RULE_ISSUES.DUPLICATE_VALUE]);
  });

  it('refuses an empty phone list', () => {
    expect(codesOf([inList([])])).toEqual([SPAM_RULE_ISSUES.EMPTY_LIST]);
  });

  it('takes a prefix of 4 digits and refuses 3', () => {
    expect(codesOf([startsWith(['0555'])])).toEqual([]);
    expect(refusalsOf(draftOf([startsWith(['055'])]))[0]?.slice(1)).toEqual([
      SPAM_RULE_ISSUES.VALUE_TOO_SHORT,
      { min: 4 },
    ]);
    expect(codesOf([startsWith(['+2135'])])).toEqual([]);
  });

  it('refuses a prefix no mobile number can start with, in any spelling', () => {
    for (const prefix of ['+0555', '0033', '0000', '1111', '5551', '2130', '+2134']) {
      expect(codesOf([startsWith([prefix])]), prefix).toEqual([SPAM_RULE_ISSUES.INVALID_PREFIX]);
    }
    for (const prefix of ['0661', '+213', '+2137', '2135', '0021', '002136']) {
      const codes = prefix === '+213' ? [SPAM_RULE_ISSUES.VALUE_TOO_SHORT] : [];
      expect(codesOf([startsWith([prefix])]), prefix).toEqual(codes);
    }
  });

  it('refuses a prefix with letters and a duplicate prefix', () => {
    expect(codesOf([startsWith(['05ab'])])).toEqual([SPAM_RULE_ISSUES.INVALID_PREFIX]);
    expect(codesOf([startsWith(['0555', '0555'])])).toEqual([SPAM_RULE_ISSUES.DUPLICATE_VALUE]);
  });
});

describe('wilaya', () => {
  const wilaya = (value: unknown): Condition => ({ field: 'wilaya', op: 'in_list', value });

  it('takes codes 1 to the last wilaya and refuses 0 and one past it', () => {
    expect(codesOf([wilaya([1, WILAYA_COUNT])])).toEqual([]);
    expect(codesOf([wilaya([0])])).toEqual([SPAM_RULE_ISSUES.OUT_OF_RANGE]);
    expect(codesOf([wilaya([WILAYA_COUNT + 1])])).toEqual([SPAM_RULE_ISSUES.OUT_OF_RANGE]);
  });

  it('refuses a duplicate, an empty list, a string and a fraction', () => {
    expect(codesOf([wilaya([16, 16])])).toEqual([SPAM_RULE_ISSUES.DUPLICATE_VALUE]);
    expect(codesOf([wilaya([])])).toEqual([SPAM_RULE_ISSUES.EMPTY_LIST]);
    expect(codesOf([wilaya(['16'])])).toEqual([SPAM_RULE_ISSUES.INVALID_VALUE]);
    expect(codesOf([wilaya([1.5])])).toEqual([SPAM_RULE_ISSUES.INVALID_VALUE]);
  });
});

describe('list caps come before any value is read', () => {
  const contains = (value: unknown): Condition => ({ field: 'name', op: 'contains', value });

  it('refuses a list over the value cap even when its values are invalid', () => {
    const texts = many(501, (i) => `v${String(i).padStart(4, '0')}`);
    expect(codesOf([contains(['  ', ...texts.slice(1)])])).toEqual([SPAM_RULE_ISSUES.LIST_TOO_LONG]);
    expect(codesOf([{ field: 'phone', op: 'in_list', value: many(501, () => 'not a phone') }])).toEqual([
      SPAM_RULE_ISSUES.LIST_TOO_LONG,
    ]);
  });

  it('refuses a list over the character cap even when its values are invalid', () => {
    const texts = many(250, (i) => `${String(i).padStart(3, '0')}${'x'.repeat(97)}`);
    expect(codesOf([contains(['  ', ...texts])])).toEqual([SPAM_RULE_ISSUES.LIST_TOO_LARGE]);
  });
});

describe('what a draft says about its lists and buyer data', () => {
  const quantity: Condition = { field: 'quantity', op: 'gte', value: 5 };

  it('marks name, address and phone as buyer data in schema.json', () => {
    expect(SPAM_RULE_SCHEMA.fields.filter(({ pii }) => pii === true).map(({ id }) => id)).toEqual([
      'name',
      'address',
      'phone',
    ]);
  });

  it('says a draft touches buyer data when any condition is on a buyer-data field', () => {
    expect(touchesBuyerData(draftOf([quantity]))).toBe(false);
    expect(touchesBuyerData(draftOf([quantity, { field: 'phone', op: 'starts_with', value: ['0555'] }]))).toBe(true);
    expect(touchesBuyerData(draftOf([{ field: 'address', op: 'contains', value: ['cité'] }]))).toBe(true);
  });

  it('counts the characters of every text value of every list', () => {
    const draft = draftOf([
      { field: 'name', op: 'contains', value: ['abc', 'de'] },
      { field: 'phone', op: 'in_list', value: ['0551234567'] },
      { field: 'wilaya', op: 'in_list', value: [16] },
      quantity,
    ]);
    expect(listCharsOf(draft)).toBe(15);
  });
});
